import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { CompiledQuery, sql } from 'kysely';
import { Redis } from 'ioredis';
import { APP_DB, COLUMN_CRYPTO_KEYS, PLATFORM_DB } from '../../common/common.module';
import { ColumnCryptoKeys } from '../../common/crypto/column-crypto';
import {
  AccountLockedError,
  STAFF_LOCKOUT_MAX_FAILURES,
  STAFF_LOCKOUT_MINUTES,
  recordFailedLogin,
  verifyPassword,
  verifyTotp,
} from '../../common/auth/credentials';
import { decryptColumn } from '../../common/crypto/column-crypto';
import {
  KyselyDatabase,
  KyselyTx,
  platformOps,
  uuidv7,
  withTenantTransaction,
  writeTenantAudit,
} from '../../common/tenancy/tenant-context';
import { newRefreshToken, signAccessToken } from '../../common/auth/tokens';
import { apiError, resolveJwtSecret } from '../shared/api-boundary';
import { RuleInvalidError, SettingsPatch, TenantSettingsService } from '../tenancy/tenant-settings.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import {
  ApprovalRecord,
  CHECKER_ROLES,
  RoleRequiredError,
  approveApprovalRecord,
  isStaffRole,
  rejectApprovalRecord,
} from './roles';

/**
 * Staff users with per-tenant roles (api.md section 13 users, spec
 * src/modules/identity), the approval lifecycle for TENANT_SETTINGS and
 * user role changes, and the password plus TOTP staff login (api.md
 * section 2). The maker-checker rules live in roles.ts and are enforced
 * here before any write; the approval table's own CHECK backs them.
 */

/** Thrown when a staff email is already registered; maps to EMAIL_EXISTS. */
export class EmailExistsError extends Error {
  constructor() {
    super('this email is already registered');
    this.name = 'EmailExistsError';
    return Object.assign(this, apiError(409, 'EMAIL_EXISTS'));
  }
}

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

/** Failed staff logins are counted in Redis (cache, sessions only): five failures lock the account. */
export interface StaffLockoutStore {
  /** Increments the counter, refreshing the window ttl on every increment. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  reset(key: string): Promise<void>;
}

export class RedisStaffLockoutStore implements StaffLockoutStore {
  constructor(private readonly redis: Redis) {}

  incr(key: string, ttlSeconds: number): Promise<number> {
    return this.redis.incr(key).then(async (count) => {
      await this.redis.expire(key, ttlSeconds);
      return count;
    });
  }

  reset(key: string): Promise<void> {
    return this.redis.del(key).then(() => undefined);
  }
}

/** The short-lived mfa_token issued between the password and the TOTP step. */
export interface MfaSessionStore {
  put(token: string, staffUserId: string, ttlSeconds: number): Promise<void>;
  get(token: string): Promise<string | null>;
  delete(token: string): Promise<void>;
}

export class RedisMfaSessionStore implements MfaSessionStore {
  constructor(private readonly redis: Redis) {}

  put(token: string, staffUserId: string, ttlSeconds: number): Promise<void> {
    return this.redis.set(`mfa:${token}`, staffUserId, 'EX', ttlSeconds).then(() => undefined);
  }

  get(token: string): Promise<string | null> {
    return this.redis.get(`mfa:${token}`);
  }

  delete(token: string): Promise<void> {
    return this.redis.del(`mfa:${token}`).then(() => undefined);
  }
}

export const MFA_TTL_SECONDS = 5 * 60;
/** Staff refresh tokens last 12 h (api.md section 1 callers table), not the shop 30 days. */
export const STAFF_REFRESH_TTL_SECONDS = 12 * 60 * 60;

export interface StaffUserRow {
  readonly staff_user_id: string;
  readonly email: string | null;
  readonly display_name: string;
  readonly status: string;
  readonly roles: string[];
}

export interface StaffLoginDependencies {
  readonly lockout: StaffLockoutStore;
  readonly mfa: MfaSessionStore;
}

export const STAFF_LOGIN_DEPS = 'IDENTITY_STAFF_LOGIN_DEPS';

@Injectable()
export class StaffService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(PLATFORM_DB) private readonly platformDb: KyselyDatabase,
    @Inject(COLUMN_CRYPTO_KEYS) private readonly keys: ColumnCryptoKeys,
    private readonly config: ConfigService,
    private readonly settings: TenantSettingsService,
    private readonly campaigns: CampaignsService,
    @Inject(STAFF_LOGIN_DEPS) private readonly deps: StaffLoginDependencies,
  ) {}

  /* ------------------------- users ------------------------- */

  async listUsers(tenantId: string): Promise<StaffUserRow[]> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select u.staff_user_id, u.email, u.display_name, u.status, coalesce(array_agg(sr.role) filter (where sr.role is not null), '{}') as roles
            from staff_user u
            join staff_role sr on sr.staff_user_id = u.staff_user_id and sr.tenant_id = ${tenantId}
            group by u.staff_user_id, u.email, u.display_name, u.status
            order by u.display_name`.compile(trx),
      );
      return rows as unknown as StaffUserRow[];
    });
  }

  async createUser(tenantId: string, actorId: string, command: { email: string; name: string; roles: string[] }): Promise<StaffUserRow> {
    const unknownRole = command.roles.find((role) => !isStaffRole(role));
    if (unknownRole) {
      throw new RuleInvalidError([{ field: 'roles', issue: `unknown role ${unknownRole}` }]);
    }
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const existing = await selectRows(trx, sql`select staff_user_id from staff_user where email = ${command.email}`.compile(trx));
      if (existing.length > 0) {
        throw new EmailExistsError();
      }
      const userId = uuidv7();
      await trx.executeQuery(
        sql`insert into staff_user (staff_user_id, email, display_name, status) values (${userId}, ${command.email}, ${command.name}, 'INVITED')`.compile(trx),
      );
      for (const role of command.roles) {
        await trx.executeQuery(
          sql`insert into staff_role (tenant_id, staff_user_id, role) values (${tenantId}, ${userId}, ${role})`.compile(trx),
        );
      }
      await writeTenantAudit(trx, {
        tenantId,
        actorId,
        action: 'CREATE',
        subjectType: 'STAFF_USER',
        subjectId: userId,
        detail: { email: command.email, roles: command.roles },
      });
      return { staff_user_id: userId, email: command.email, display_name: command.name, status: 'INVITED', roles: command.roles };
    });
  }

  /* ----------------- user change approvals ----------------- */

  /**
   * PATCH /v1/users/{id} (maker). The applied 0002 approval table's
   * subject_type CHECK has no user kind, so user role changes are stored
   * under TENANT_SETTINGS with the user id as subject_id; the PROPOSE
   * audit row carries kind USER and the payload.
   */
  async submitUserChange(tenantId: string, makerId: string, userId: string, change: { roles?: string[]; active?: boolean }, approvalId: string): Promise<{ approval_id: string }> {
    if (change.roles) {
      const unknownRole = change.roles.find((role) => !isStaffRole(role));
      if (unknownRole) {
        throw new RuleInvalidError([{ field: 'roles', issue: `unknown role ${unknownRole}` }]);
      }
    }
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const user = await selectRows(
        trx,
        sql`select u.staff_user_id from staff_user u join staff_role sr on sr.staff_user_id = u.staff_user_id and sr.tenant_id = ${tenantId}
            where u.staff_user_id = ${userId}`.compile(trx),
      );
      if (user.length === 0) {
        throw Object.assign(new Error('no such staff user in this tenant'), apiError(404, 'NOT_FOUND'));
      }
      const versions = await selectRows(
        trx,
        sql`select coalesce(max(subject_version), 0) as top from approval
            where tenant_id = ${tenantId} and subject_type = 'TENANT_SETTINGS' and subject_id = ${userId}`.compile(trx),
      );
      const subjectVersion = (versions[0].top as number) + 1;
      await trx.executeQuery(
        sql`insert into approval (tenant_id, approval_id, subject_type, subject_id, subject_version, maker_id, status, created_by)
          values (${tenantId}, ${approvalId}, 'TENANT_SETTINGS', ${userId}, ${subjectVersion}, ${makerId}, 'PENDING', ${makerId})`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId: makerId,
        action: 'PROPOSE',
        subjectType: 'TENANT_SETTINGS',
        subjectId: userId,
        detail: { approval_id: approvalId, kind: 'USER', change, user_id: userId, subject_version: subjectVersion },
      });
    });
    return { approval_id: approvalId };
  }

  /* ------------- approval lifecycle (both kinds) ------------- */

  async listApprovals(tenantId: string): Promise<(ApprovalRecord & { kind?: string })[]> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select approval_id, subject_type, subject_id, subject_version, maker_id, checker_id, status, reason, decided_at
            from approval order by created_at desc`.compile(trx),
      );
      const records = rows as unknown as ApprovalRecord[];
      return records.map((record) => ({ ...record, kind: record.subject_id === tenantId ? 'TENANT_SETTINGS' : 'USER' }));
    });
  }

  /**
   * POST /v1/approvals/{id}/approve (checker for the kind). Order inside
   * the transaction: load, transition (self-approval and state refused
   * here, before any write), apply the change, then persist the decision
   * with its audit row. The approval table's CHECK refuses
   * checker_id = maker_id as the last line of defence.
   */
  async approveApproval(tenantId: string, checkerId: string, approvalId: string, now: Date): Promise<{ approval_id: string; status: 'APPROVED' }> {
    await this.requireCheckerRole(tenantId, checkerId);
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(trx, sql`select * from approval where approval_id = ${approvalId}`.compile(trx));
      if (rows.length === 0) {
        throw Object.assign(new Error('no such approval'), apiError(404, 'NOT_FOUND'));
      }
      const record = rows[0] as unknown as ApprovalRecord;
      const decided = approveApprovalRecord(record, checkerId, now);

      const propose = await selectRows(
        trx,
        sql`select detail from audit_record where action = 'PROPOSE' and detail->>'approval_id' = ${approvalId}
            order by occurred_at desc limit 1`.compile(trx),
      );
      const detail = (propose[0]?.detail ?? {}) as { kind?: string; change?: SettingsPatch & { roles?: string[]; active?: boolean } };

      if (detail.kind === 'TENANT_SETTINGS') {
        await this.settings.applyApprovedChange(tenantId, checkerId, approvalId, (detail.change ?? {}) as SettingsPatch);
      } else if (detail.kind === 'CAMPAIGN_VERSION') {
        await this.campaigns.applyApprovedChange(tenantId, checkerId, approvalId, detail as { campaign_id?: string; version?: number });
      } else if (detail.kind === 'USER') {
        await this.applyUserChange(trx, tenantId, record.subject_id, detail.change ?? {});
      } else {
        throw new RuleInvalidError([{ field: 'kind', issue: `unknown approval kind ${detail.kind ?? 'missing'}` }]);
      }

      await trx.executeQuery(
        sql`update approval set status = 'APPROVED', checker_id = ${checkerId}, decided_at = ${decided.decided_at}, updated_at = now()
            where approval_id = ${approvalId}`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'ROLE_CHANGE',
        subjectType: 'TENANT_SETTINGS',
        subjectId: record.subject_id,
        detail: { approval_id: approvalId, kind: detail.kind ?? 'TENANT_SETTINGS' },
      });
    });
    return { approval_id: approvalId, status: 'APPROVED' };
  }

  async rejectApproval(tenantId: string, checkerId: string, approvalId: string, reason: string | undefined, now: Date): Promise<{ approval_id: string; status: 'REJECTED' }> {
    await this.requireCheckerRole(tenantId, checkerId);
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(trx, sql`select * from approval where approval_id = ${approvalId}`.compile(trx));
      if (rows.length === 0) {
        throw Object.assign(new Error('no such approval'), apiError(404, 'NOT_FOUND'));
      }
      const record = rows[0] as unknown as ApprovalRecord;
      const decided = rejectApprovalRecord(record, checkerId, reason, now);
      const propose = await selectRows(
        trx,
        sql`select detail from audit_record where action = 'PROPOSE' and detail->>'approval_id' = ${approvalId}
            order by occurred_at desc limit 1`.compile(trx),
      );
      const detail = (propose[0]?.detail ?? {}) as { kind?: string; campaign_id?: string };
      if (detail.kind === 'CAMPAIGN_VERSION') {
        await this.campaigns.applyRejectedChange(tenantId, checkerId, approvalId, detail, decided.reason ?? '');
      }
      await trx.executeQuery(
        sql`update approval set status = 'REJECTED', checker_id = ${checkerId}, reason = ${decided.reason}, decided_at = ${decided.decided_at}, updated_at = now()
            where approval_id = ${approvalId}`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'REJECT',
        subjectType: 'TENANT_SETTINGS',
        subjectId: record.subject_id,
        detail: { approval_id: approvalId, reason: decided.reason },
      });
    });
    return { approval_id: approvalId, status: 'REJECTED' };
  }

  /** Lands an approved user change: the role set replaces, active flips the status. */
  private async applyUserChange(trx: KyselyTx, tenantId: string, userId: string, change: { roles?: string[]; active?: boolean }): Promise<void> {
    if (change.roles !== undefined) {
      await trx.executeQuery(
        sql`delete from staff_role where tenant_id = ${tenantId} and staff_user_id = ${userId}`.compile(trx),
      );
      for (const role of change.roles) {
        await trx.executeQuery(
          sql`insert into staff_role (tenant_id, staff_user_id, role) values (${tenantId}, ${userId}, ${role})`.compile(trx),
        );
      }
    }
    if (change.active !== undefined) {
      await trx.executeQuery(
        sql`update staff_user set status = ${change.active ? 'ACTIVE' : 'DISABLED'} where staff_user_id = ${userId}`.compile(trx),
      );
    }
  }

  private async requireCheckerRole(tenantId: string, checkerId: string): Promise<void> {
    const held = await withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select role from staff_role where tenant_id = ${tenantId} and staff_user_id = ${checkerId}`.compile(trx),
      );
      return rows.map((row) => row.role as string);
    });
    if (!CHECKER_ROLES.some((role) => held.includes(role))) {
      throw new RoleRequiredError(CHECKER_ROLES);
    }
  }

  /* --------------------- staff login --------------------- */

  /**
   * POST /v1/auth/staff/login: argon2 password, failed-login lockout
   * through the kernel's recordFailedLogin (5 failures, 15 minutes,
   * counted in Redis), then the mfa_token for the TOTP step.
   */
  async staffLogin(command: { email: string; password: string }, now: Date): Promise<{ mfa_token: string }> {
    const lockKey = `lockout:staff:${command.email}`;
    const count = await this.deps.lockout.incr(lockKey, STAFF_LOCKOUT_MINUTES * 60);
    const user = await this.findStaffByEmail(command.email);
    if (!user) {
      throw Object.assign(new Error('credentials are invalid'), apiError(401, 'CREDENTIALS_INVALID'));
    }
    if (count > STAFF_LOCKOUT_MAX_FAILURES) {
      throw new AccountLockedError(new Date(now.getTime() + STAFF_LOCKOUT_MINUTES * 60 * 1000));
    }
    try {
      await verifyPassword(user.password_hash as string | null, command.password);
    } catch (error) {
      recordFailedLogin({ failedCount: count, lockedUntil: null }, now);
      throw error;
    }
    await this.deps.lockout.reset(lockKey);

    const mfaToken = randomBytes(32).toString('base64url');
    await this.deps.mfa.put(mfaToken, user.staff_user_id as string, MFA_TTL_SECONDS);
    return { mfa_token: mfaToken };
  }

  /**
   * POST /v1/auth/staff/mfa: verifies the TOTP, then issues the staff
   * access token scoped to the first tenant holding roles (the admin
   * switches with /v1/session/switch), the 12 h refresh token and the
   * tenant list for the brand switcher.
   */
  async staffMfa(command: { mfa_token: string; totp: string; device_id?: string }, now: Date): Promise<{ access_token: string; refresh_token: string; expires_in: number; tenants: { tenant_id: string; display_name: string; accent: string | null; roles: string[] }[] }> {
    const staffUserId = await this.deps.mfa.get(command.mfa_token);
    if (!staffUserId) {
      throw Object.assign(new Error('the mfa token is unknown or expired'), apiError(422, 'TOTP_INVALID'));
    }
    const user = await this.findStaffByEmail(null, staffUserId);
    if (!user || !user.totp_secret_ciphertext) {
      throw Object.assign(new Error('TOTP code is invalid'), apiError(422, 'TOTP_INVALID'));
    }
    const secret = decryptColumn(
      user.totp_secret_ciphertext as Buffer,
      (version) => (version === this.keys.keyVersion ? this.keys.masterKey : undefined),
    ).plaintext;
    verifyTotp(secret, command.totp);
    await this.deps.mfa.delete(command.mfa_token);

    const memberships = await platformOps(this.db, this.platformDb, async (trx) => {
      return selectRows(
        trx,
        sql`select sr.tenant_id, t.display_name, ts.accent_hex, array_agg(sr.role) as roles
            from staff_role sr
            join tenant t on t.tenant_id = sr.tenant_id
            left join tenant_settings ts on ts.tenant_id = sr.tenant_id
            where sr.staff_user_id = ${staffUserId}
            group by sr.tenant_id, t.display_name, ts.accent_hex
            order by sr.tenant_id`.compile(trx),
      );
    }, {
      actorType: 'PLATFORM_JOB',
      actorId: 'identity.staff-login',
      action: 'staff.tenants.read',
      detail: { staff_user_id: staffUserId },
    });
    const tenants = memberships.map((row) => ({
      tenant_id: row.tenant_id as string,
      display_name: row.display_name as string,
      accent: (row.accent_hex as string | null) ?? null,
      roles: (row.roles as string[]) ?? [],
    }));
    const first = tenants[0];

    const accessToken = await signAccessToken(
      { kind: 'staff', staffUserId, tenantId: first ? first.tenant_id : '', roles: first ? first.roles : [] },
      resolveJwtSecret(this.config),
    );
    const deviceId = command.device_id ?? 'staff-web';
    const familyId = uuidv7();
    const fresh = newRefreshToken('STAFF', staffUserId, deviceId, familyId, now);
    const record = { ...fresh.record, expiresAt: new Date(now.getTime() + STAFF_REFRESH_TTL_SECONDS * 1000) };
    await withTenantTransaction(this.db, null, async (trx) => {
      await trx.executeQuery(
        sql`insert into refresh_token (token_hash, subject_type, subject_id, device_id, family_id, expires_at)
          values (${Buffer.from(record.tokenHash, 'hex')}, ${record.subjectType}, ${record.subjectId}, ${record.deviceId}, ${record.familyId}, ${record.expiresAt})`.compile(trx),
      );
    }, { allowPlatformOps: true });
    return { access_token: accessToken, refresh_token: fresh.token, expires_in: STAFF_REFRESH_TTL_SECONDS, tenants };
  }

  async findStaffByEmail(email: string | null, staffUserId?: string): Promise<RawRow | undefined> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const rows = staffUserId
        ? await selectRows(trx, sql`select * from staff_user where staff_user_id = ${staffUserId}`.compile(trx))
        : await selectRows(trx, sql`select * from staff_user where email = ${email}`.compile(trx));
      return rows[0];
    }, {
      actorType: 'PLATFORM_JOB',
      actorId: 'identity.staff-login',
      action: 'staff.login.read',
      detail: { email, staff_user_id: staffUserId ?? null },
    });
  }
}
