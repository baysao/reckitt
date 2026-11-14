import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompiledQuery, sql } from 'kysely';
import { Redis } from 'ioredis';
import { APP_DB, COLUMN_CRYPTO_KEYS, PLATFORM_DB } from '../../common/common.module';
import { ColumnCryptoKeys } from '../../common/crypto/column-crypto';
import { encryptColumn, hmacBlindIndex, normalisePhone } from '../../common/crypto/column-crypto';
import {
  OtpInvalidError,
  OtpRateLimiter,
  OtpRateStore,
  generateOtp,
  hashOtp,
  verifyOtp,
  OTP_TTL_SECONDS,
} from '../../common/auth/otp';
import { bumpLockout, hashPin, isLocked, PinLockedError, validatePinFormat, verifyPin, PIN_LOCK_MINUTES, PIN_MAX_FAILURES } from '../../common/auth/pin';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  evaluateRefresh,
  hashRefreshToken,
  newRefreshToken,
  RefreshSubjectType,
  RefreshTokenRecord,
  signAccessToken,
  verifyAccessToken,
} from '../../common/auth/tokens';
import {
  KyselyDatabase,
  KyselyTx,
  platformOps,
  uuidv7,
  withTenantTransaction,
} from '../../common/tenancy/tenant-context';
import { apiError, resolveJwtSecret } from '../shared/api-boundary';

/**
 * Shop identity and session (api.md section 2, spec src/modules/identity):
 * OTP login, refresh rotation and logout, the membership switcher, the
 * shop /v1/me surface and the PIN. The linking routes live in
 * linking.service; the staff password login lives in staff.service.
 */

export class OtpExpiredError extends Error {
  constructor() {
    super('the one-time code has expired');
    this.name = 'OtpExpiredError';
    return Object.assign(this, apiError(422, 'OTP_EXPIRED'));
  }
}

export class OtpLockedError extends Error {
  constructor() {
    super('too many wrong one-time codes for this request');
    this.name = 'OtpLockedError';
    return Object.assign(this, apiError(409, 'OTP_LOCKED'));
  }
}

export class RefreshInvalidError extends Error {
  constructor(message = 'the refresh token is invalid, expired or already used') {
    super(message);
    this.name = 'RefreshInvalidError';
    return Object.assign(this, apiError(401, 'REFRESH_INVALID'));
  }
}

export class DeviceMismatchError extends Error {
  constructor() {
    super('the refresh token belongs to another device');
    this.name = 'DeviceMismatchError';
    return Object.assign(this, apiError(401, 'DEVICE_MISMATCH'));
  }
}

export class MembershipNotFoundError extends Error {
  constructor() {
    super('no such membership for this identity');
    this.name = 'MembershipNotFoundError';
    return Object.assign(this, apiError(404, 'MEMBERSHIP_NOT_FOUND'));
  }
}

export class MembershipBlockedError extends Error {
  constructor(status: string) {
    super(`this membership is ${status} and cannot be used`);
    this.name = 'MembershipBlockedError';
    return Object.assign(this, apiError(403, 'MEMBERSHIP_BLOCKED'));
  }
}

export class RedisConfigError extends Error {
  constructor() {
    super('REDIS_URL is missing: the OTP rate limiter cannot count requests without it');
    this.name = 'RedisConfigError';
  }
}

/** Five wrong codes lock the challenge (the same threshold as the PIN rule). */
export const OTP_MAX_ATTEMPTS = 5;

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

async function selectOneRow(trx: KyselyTx, query: CompiledQuery): Promise<RawRow | undefined> {
  return (await selectRows(trx, query))[0];
}

/** Redis-backed counter store for the kernel's OtpRateLimiter. */
export class RedisOtpRateStore implements OtpRateStore {
  constructor(private readonly redis: Redis) {}

  async incr(key: string, ttlSeconds: number): Promise<number> {
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, ttlSeconds);
    }
    return count;
  }
}

/* ------------------------------------------------------------------ */
/* Stores                                                              */
/* ------------------------------------------------------------------ */

/** Refresh token persistence; the rotation rules stay in the kernel. */
export interface RefreshTokenStore {
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | undefined>;
  insert(record: RefreshTokenRecord): Promise<void>;
  revokeByHash(tokenHash: string, revokedAt: Date): Promise<void>;
  revokeFamily(familyId: string, revokedAt: Date): Promise<void>;
}

export class KyselyRefreshTokenStore implements RefreshTokenStore {
  constructor(private readonly db: KyselyDatabase) {}

  private run<T>(fn: (trx: KyselyTx) => Promise<T>): Promise<T> {
    return withTenantTransaction(this.db, null, fn, { allowPlatformOps: true });
  }

  private toRecord(row: RawRow): RefreshTokenRecord {
    const hash = row.token_hash as Buffer;
    return {
      tokenHash: Buffer.isBuffer(hash) ? hash.toString('hex') : String(hash),
      subjectType: row.subject_type as RefreshSubjectType,
      subjectId: row.subject_id as string,
      deviceId: row.device_id as string,
      familyId: row.family_id as string,
      expiresAt: new Date(row.expires_at as string),
      revokedAt: row.revoked_at ? new Date(row.revoked_at as string) : null,
    };
  }

  async findByHash(tokenHash: string): Promise<RefreshTokenRecord | undefined> {
    return this.run(async (trx) => {
      const row = await selectOneRow(trx, sql`select * from refresh_token where token_hash = ${Buffer.from(tokenHash, 'hex')}`.compile(trx));
      return row ? this.toRecord(row) : undefined;
    });
  }

  async insert(record: RefreshTokenRecord): Promise<void> {
    await this.run(async (trx) => {
      await trx.executeQuery(
        sql`insert into refresh_token (token_hash, subject_type, subject_id, device_id, family_id, expires_at)
          values (${Buffer.from(record.tokenHash, 'hex')}, ${record.subjectType}, ${record.subjectId}, ${record.deviceId}, ${record.familyId}, ${record.expiresAt})`.compile(trx),
      );
    });
  }

  async revokeByHash(tokenHash: string, revokedAt: Date): Promise<void> {
    await this.run(async (trx) => {
      await trx.executeQuery(
        sql`update refresh_token set revoked_at = ${revokedAt} where token_hash = ${Buffer.from(tokenHash, 'hex')} and revoked_at is null`.compile(trx),
      );
    });
  }

  async revokeFamily(familyId: string, revokedAt: Date): Promise<void> {
    await this.run(async (trx) => {
      await trx.executeQuery(
        sql`update refresh_token set revoked_at = ${revokedAt} where family_id = ${familyId} and revoked_at is null`.compile(trx),
      );
    });
  }
}

/** The membership rows the session flows read, with the brand fields joined. */
export interface MembershipRow {
  readonly membership_id: string;
  readonly tenant_id: string;
  readonly shop_identity_id: string;
  readonly shop_name: string;
  readonly current_tier: string;
  readonly status: string;
  readonly brand_name: string;
  readonly app_name: string;
  readonly logo_object_key: string | null;
  readonly accent: string;
}

/**
 * Cross-tenant membership reads for the session flows. The shop's list of
 * links spans tenants, so these run on the platform_ops pool (the
 * platform is the controller of the link list, spec section 3) and every
 * call lands a platform audit row.
 */
export interface MembershipDirectory {
  findMembershipById(membershipId: string): Promise<MembershipRow | undefined>;
  listMembershipsOfIdentity(shopIdentityId: string): Promise<MembershipRow[]>;
  listTenantsOfStaff(staffUserId: string): Promise<{ tenant_id: string; display_name: string; accent: string | null; roles: string[] }[]>;
}

const MEMBERSHIP_SELECT = `select m.membership_id, m.tenant_id, m.shop_identity_id, m.shop_name, m.current_tier, m.status,
    t.display_name as brand_name, ts.app_display_name as app_name, ts.logo_object_key, ts.accent_hex as accent
  from shop_membership m
  join tenant t on t.tenant_id = m.tenant_id
  left join tenant_settings ts on ts.tenant_id = m.tenant_id`;

export class KyselyMembershipDirectory implements MembershipDirectory {
  constructor(
    private readonly db: KyselyDatabase,
    private readonly platformDb: KyselyDatabase,
  ) {}

  private audit(detail: Record<string, unknown>) {
    return {
      actorType: 'PLATFORM_JOB' as const,
      actorId: 'identity.session',
      action: 'identity.membership.read',
      detail,
    };
  }

  async findMembershipById(membershipId: string): Promise<MembershipRow | undefined> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(trx, sql`${sql.raw(MEMBERSHIP_SELECT)} where m.membership_id = ${membershipId}`.compile(trx));
      return rows[0] as unknown as MembershipRow | undefined;
    }, this.audit({ membership_id: membershipId }));
  }

  async listMembershipsOfIdentity(shopIdentityId: string): Promise<MembershipRow[]> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`${sql.raw(MEMBERSHIP_SELECT)} where m.shop_identity_id = ${shopIdentityId} order by t.display_name`.compile(trx),
      );
      return rows as unknown as MembershipRow[];
    }, this.audit({ shop_identity_id: shopIdentityId }));
  }

  async listTenantsOfStaff(staffUserId: string): Promise<{ tenant_id: string; display_name: string; accent: string | null; roles: string[] }[]> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select sr.tenant_id, t.display_name, ts.accent_hex as accent, array_agg(sr.role) as roles
            from staff_role sr
            join tenant t on t.tenant_id = sr.tenant_id
            left join tenant_settings ts on ts.tenant_id = sr.tenant_id
            where sr.staff_user_id = ${staffUserId}
            group by sr.tenant_id, t.display_name, ts.accent_hex
            order by sr.tenant_id`.compile(trx),
      );
      return rows.map((row) => ({
        tenant_id: row.tenant_id as string,
        display_name: row.display_name as string,
        accent: (row.accent as string | null) ?? null,
        roles: (row.roles as string[]) ?? [],
      }));
    }, this.audit({ staff_user_id: staffUserId }));
  }
}

/* ------------------------------------------------------------------ */
/* Pure session decisions                                              */
/* ------------------------------------------------------------------ */

export type SessionPrincipal =
  | { readonly kind: 'shop'; readonly subjectId: string; readonly refreshHash?: string; readonly deviceId?: string }
  | { readonly kind: 'staff'; readonly subjectId: string; readonly refreshHash?: string; readonly deviceId?: string };

/** The pure switch decision: ownership first, then the usable status. */
export function decideSessionSwitch(
  identityId: string,
  membership: MembershipRow | undefined,
): { ok: true; membership: MembershipRow } | { ok: false; error: MembershipNotFoundError | MembershipBlockedError } {
  if (!membership || membership.shop_identity_id !== identityId) {
    return { ok: false, error: new MembershipNotFoundError() };
  }
  if (membership.status !== 'ACTIVE') {
    return { ok: false, error: new MembershipBlockedError(membership.status) };
  }
  return { ok: true, membership };
}

/* ------------------------------------------------------------------ */
/* The service                                                         */
/* ------------------------------------------------------------------ */

export const SHOP_IDENTITY_DEPS = 'SHOP_IDENTITY_DEPS';

export interface ShopIdentityServiceDependencies {
  readonly limiter: OtpRateLimiter;
  readonly refreshStore: RefreshTokenStore;
  readonly directory: MembershipDirectory;
}

@Injectable()
export class ShopIdentityService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(PLATFORM_DB) private readonly platformDb: KyselyDatabase,
    @Inject(COLUMN_CRYPTO_KEYS) private readonly keys: ColumnCryptoKeys,
    private readonly config: ConfigService,
    @Inject(SHOP_IDENTITY_DEPS) private readonly deps: ShopIdentityServiceDependencies,
  ) {}

  /* ------------------------ OTP login ------------------------ */

  /**
   * POST /v1/auth/otp/request: normalises the phone (PHONE_INVALID),
   * counts the request through the kernel limiter with the Redis store
   * (RATE_LIMITED), then stores the hashed 6-digit code as an
   * otp_challenge row. The SMS or ZNS adapter that delivers the code is a
   * notifications-phase seam; the response shape is the api.md one.
   */
  async requestOtp(command: { phone: string; device_id?: string; purpose?: string }, now: Date): Promise<{ request_id: string; expires_in: number; length: number }> {
    const e164 = normalisePhone(command.phone);
    const phoneHmac = hmacBlindIndex(e164, this.keys.hmacKey, this.keys.keyVersion);
    await this.deps.limiter.countRequest(phoneHmac.toString('hex'), command.device_id ?? null);
    const code = generateOtp();
    const codeHash = await hashOtp(code);
    const otpId = uuidv7();
    const purpose = command.purpose ?? 'LOGIN';
    await withTenantTransaction(this.db, null, async (trx) => {
      await trx.executeQuery(
        sql`insert into otp_challenge (otp_id, phone_hmac, device_id, purpose, code_hash, expires_at)
          values (${otpId}, ${phoneHmac}, ${command.device_id ?? null}, ${purpose}, ${codeHash}, ${new Date(now.getTime() + OTP_TTL_SECONDS * 1000)})`.compile(trx),
      );
    }, { allowPlatformOps: true });
    return { request_id: otpId, expires_in: OTP_TTL_SECONDS, length: 6 };
  }

  /**
   * POST /v1/auth/otp/verify: verifies the code against the challenge
   * (attempts counted, OTP_LOCKED after five wrong codes), creates the
   * shop_identity when the phone is new (encrypted under MASTER_KEY,
   * matched by the blind index) or resolves the rep staff_user, and
   * issues the 30-day device-bound refresh token. The body carries the
   * phone the device already holds because the applied otp_challenge has
   * no ciphertext column and the encrypted identity row cannot be created
   * without it. The access token is deliberately absent: it is scoped to
   * a membership only through /v1/session/switch, so it never lists the
   * other brands.
   */
  async verifyOtp(command: { request_id: string; code: string; phone: string; device_id: string; device_name?: string }, now: Date): Promise<{ refresh_token: string; identity: { id: string; name: string | null }; memberships_count: number }> {
    const record = await withTenantTransaction(this.db, null, async (trx) =>
      selectOneRow(trx, sql`select * from otp_challenge where otp_id = ${command.request_id}`.compile(trx)), { allowPlatformOps: true });
    if (!record || record.consumed_at !== null) {
      throw new OtpInvalidError('this one-time request is unknown or already used');
    }
    if (new Date(record.expires_at as string).getTime() <= now.getTime()) {
      throw new OtpExpiredError();
    }
    if ((record.attempts as number) >= OTP_MAX_ATTEMPTS) {
      throw new OtpLockedError();
    }
    const e164 = normalisePhone(command.phone);
    const presentedHmac = hmacBlindIndex(e164, this.keys.hmacKey, this.keys.keyVersion);
    if (Buffer.compare(presentedHmac, record.phone_hmac as Buffer) !== 0) {
      throw new OtpInvalidError('this phone does not match the one-time request');
    }

    try {
      await verifyOtp(record.code_hash as string, command.code);
    } catch (error) {
      await withTenantTransaction(this.db, null, async (trx) => {
        await trx.executeQuery(
          sql`update otp_challenge set attempts = attempts + 1 where otp_id = ${command.request_id}`.compile(trx),
        );
      }, { allowPlatformOps: true });
      throw error;
    }
    await withTenantTransaction(this.db, null, async (trx) => {
      await trx.executeQuery(
        sql`update otp_challenge set consumed_at = ${now} where otp_id = ${command.request_id}`.compile(trx),
      );
    }, { allowPlatformOps: true });

    const identity = await this.resolveIdentityByPhone(presentedHmac, e164);
    const membershipsCount = identity.kind === 'rep'
      ? (await this.deps.directory.listTenantsOfStaff(identity.id)).length
      : (await this.deps.directory.listMembershipsOfIdentity(identity.id)).length;

    const familyId = uuidv7();
    const fresh = newRefreshToken(identity.kind === 'rep' ? 'STAFF' : 'SHOP', identity.id, command.device_id, familyId, now);
    await this.deps.refreshStore.insert(fresh.record);
    return {
      refresh_token: fresh.token,
      identity: { id: identity.id, name: identity.name },
      memberships_count: membershipsCount,
    };
  }

  /** Finds or creates the platform identity behind a verified phone. */
  private async resolveIdentityByPhone(phoneHmac: Buffer, e164: string): Promise<{ kind: 'shop' | 'rep'; id: string; name: string | null }> {
    return withTenantTransaction(this.db, null, async (trx) => {
      const shopRows = await selectRows(trx, sql`select * from shop_identity where phone_hmac = ${phoneHmac}`.compile(trx));
      if (shopRows.length > 0) {
        const shop = shopRows[0];
        if (shop.verification_status === 'UNVERIFIED') {
          await trx.executeQuery(
            sql`update shop_identity set verification_status = 'OTP_VERIFIED' where shop_identity_id = ${shop.shop_identity_id}`.compile(trx),
          );
        }
        return { kind: 'shop' as const, id: shop.shop_identity_id as string, name: (shop.verified_name as string | null) ?? null };
      }
      const staffRows = await selectRows(
        trx,
        sql`select staff_user_id, display_name from staff_user where phone_hmac = ${phoneHmac}`.compile(trx),
      );
      if (staffRows.length > 0) {
        return { kind: 'rep' as const, id: staffRows[0].staff_user_id as string, name: staffRows[0].display_name as string };
      }
      const identityId = uuidv7();
      const ciphertext = encryptColumn(e164, this.keys.masterKey, this.keys.keyVersion);
      await trx.executeQuery(
        sql`insert into shop_identity (shop_identity_id, phone_ciphertext, phone_hmac, key_version, verification_status, status)
          values (${identityId}, ${ciphertext}, ${phoneHmac}, ${this.keys.keyVersion}, 'OTP_VERIFIED', 'ACTIVE')`.compile(trx),
      );
      return { kind: 'shop' as const, id: identityId, name: null };
    }, { allowPlatformOps: true });
  }

  /* --------------------- refresh and logout --------------------- */

  /**
   * POST /v1/auth/refresh: the decision is the kernel's evaluateRefresh.
   * Rotation writes a new record in the same family and revokes the old;
   * reuse of a rotated token revokes the family (REFRESH_INVALID); a
   * token bound to another device is DEVICE_MISMATCH. A shop refresh
   * whose session has no brand selected yet (subject still the identity)
   * stays unrotated and is REFRESH_INVALID until /v1/session/switch
   * scopes it.
   */
  async refreshSession(bearer: string | null, command: { refresh_token?: string; device_id?: string; tenant_id?: string }, now: Date): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
    const presented = command.refresh_token ?? bearer;
    if (!presented) {
      throw new RefreshInvalidError('no refresh token was presented');
    }
    const record = await this.deps.refreshStore.findByHash(hashRefreshToken(presented));
    if (!record) {
      throw new RefreshInvalidError();
    }
    if (command.device_id !== undefined && command.device_id !== record.deviceId) {
      throw new DeviceMismatchError();
    }
    if (record.subjectType === 'SHOP') {
      const membership = await this.deps.directory.findMembershipById(record.subjectId);
      if (!membership) {
        throw new RefreshInvalidError('no brand is selected for this session yet; call /v1/session/switch first');
      }
      if (membership.status !== 'ACTIVE') {
        throw new MembershipBlockedError(membership.status);
      }
      return this.finishRefresh(presented, record, now, () =>
        signAccessToken(
          {
            kind: 'shop',
            shopIdentityId: membership.shop_identity_id,
            tenantId: membership.tenant_id,
            membershipId: membership.membership_id,
          },
          resolveJwtSecret(this.config),
        ),
      );
    }
    const tenants = await this.deps.directory.listTenantsOfStaff(record.subjectId);
    const chosen = command.tenant_id ? tenants.find((tenant) => tenant.tenant_id === command.tenant_id) : tenants[0];
    if (command.tenant_id && !chosen) {
      throw new MembershipNotFoundError();
    }
    return this.finishRefresh(presented, record, now, () =>
      signAccessToken(
        { kind: 'staff', staffUserId: record.subjectId, tenantId: chosen ? chosen.tenant_id : '', roles: chosen ? chosen.roles : [] },
        resolveJwtSecret(this.config),
      ),
    );
  }

  /** evaluateRefresh decides; this applies the outcome and issues the replacement token. */
  private async finishRefresh(
    presented: string,
    record: RefreshTokenRecord,
    now: Date,
    issue: () => Promise<string>,
  ): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
    const outcome = evaluateRefresh(presented, record.deviceId, record, now);
    if (outcome.action === 'reject') {
      throw new RefreshInvalidError();
    }
    if (outcome.action === 'revokeFamily') {
      await this.deps.refreshStore.revokeFamily(outcome.familyId, now);
      throw new RefreshInvalidError('this refresh token was reused, so the session family is revoked');
    }
    await this.deps.refreshStore.revokeByHash(record.tokenHash, now);
    const replacement = newRefreshToken(record.subjectType, record.subjectId, record.deviceId, record.familyId, now);
    await this.deps.refreshStore.insert(replacement.record);
    const accessToken = await issue();
    return { access_token: accessToken, refresh_token: replacement.token, expires_in: ACCESS_TOKEN_TTL_SECONDS };
  }

  /** POST /v1/auth/logout: revokes the presented token; 204 either way, so logout stays idempotent. */
  async logout(refreshToken: string, now: Date): Promise<void> {
    const record = await this.deps.refreshStore.findByHash(hashRefreshToken(refreshToken));
    if (record && record.revokedAt === null) {
      await this.deps.refreshStore.revokeByHash(record.tokenHash, now);
    }
  }

  /* ------------------- memberships and switch ------------------- */

  /**
   * GET /v1/me/memberships: the caller's own links, never another
   * identity's. balance is 0 and as_of is now: the ledger lands in phase
   * 2 and the nightly-run projection owns the real balance. logo_url is
   * null until the object-storage signer exists.
   */
  async getMemberships(principal: SessionPrincipal, now: Date): Promise<{ items: Record<string, unknown>[] }> {
    if (principal.kind === 'staff') {
      const tenants = await this.deps.directory.listTenantsOfStaff(principal.subjectId);
      return {
        items: tenants.map((tenant) => ({
          membership_id: null,
          tenant_id: tenant.tenant_id,
          brand_name: tenant.display_name,
          app_name: tenant.display_name,
          logo_url: null,
          accent: tenant.accent,
          tier: null,
          balance: 0,
          as_of: now.toISOString(),
          roles: tenant.roles,
        })),
      };
    }
    const identityId = await this.resolveShopIdentity(principal);
    const memberships = await this.deps.directory.listMembershipsOfIdentity(identityId);
    return {
      items: memberships.map((membership) => ({
        membership_id: membership.membership_id,
        tenant_id: membership.tenant_id,
        brand_name: membership.brand_name,
        app_name: membership.app_name,
        logo_url: null,
        accent: membership.accent,
        tier: membership.current_tier,
        balance: 0,
        as_of: now.toISOString(),
      })),
    };
  }

  /**
   * POST /v1/session/switch: issues the access token scoped to the chosen
   * membership only. When the caller authenticated with the refresh
   * token, the session rotates onto the chosen membership so later
   * /v1/auth/refresh calls re-issue the same scope.
   */
  async switchSession(principal: SessionPrincipal, command: { membership_id?: string; tenant_id?: string }, now: Date): Promise<{ access_token: string; expires_in: number; refresh_token?: string }> {
    if (principal.kind === 'staff') {
      const tenants = await this.deps.directory.listTenantsOfStaff(principal.subjectId);
      const chosen = command.tenant_id ? tenants.find((tenant) => tenant.tenant_id === command.tenant_id) : undefined;
      if (!chosen) {
        throw new MembershipNotFoundError();
      }
      const accessToken = await signAccessToken(
        { kind: 'staff', staffUserId: principal.subjectId, tenantId: chosen.tenant_id, roles: chosen.roles },
        resolveJwtSecret(this.config),
      );
      return { access_token: accessToken, expires_in: ACCESS_TOKEN_TTL_SECONDS };
    }
    if (!command.membership_id) {
      throw Object.assign(new Error('membership_id is required for a shop session switch'), apiError(400, 'VALIDATION'));
    }
    const identityId = await this.resolveShopIdentity(principal);
    const decision = decideSessionSwitch(identityId, await this.deps.directory.findMembershipById(command.membership_id));
    if (!decision.ok) {
      throw decision.error;
    }
    const membership = decision.membership;
    const accessToken = await signAccessToken(
      {
        kind: 'shop',
        shopIdentityId: membership.shop_identity_id,
        tenantId: membership.tenant_id,
        membershipId: membership.membership_id,
      },
      resolveJwtSecret(this.config),
    );
    if (principal.refreshHash) {
      const familyId = uuidv7();
      await this.deps.refreshStore.revokeByHash(principal.refreshHash, now);
      const rotated = newRefreshToken('SHOP', membership.membership_id, principal.deviceId ?? '', familyId, now);
      await this.deps.refreshStore.insert(rotated.record);
      return { access_token: accessToken, expires_in: ACCESS_TOKEN_TTL_SECONDS, refresh_token: rotated.token };
    }
    return { access_token: accessToken, expires_in: ACCESS_TOKEN_TTL_SECONDS };
  }

  /**
   * A shop refresh subject is the identity before the first switch and
   * the membership after it; this resolves both to the identity id.
   */
  private async resolveShopIdentity(principal: { kind: 'shop'; subjectId: string }): Promise<string> {
    const asMembership = await this.deps.directory.findMembershipById(principal.subjectId);
    if (asMembership) {
      return asMembership.shop_identity_id;
    }
    return principal.subjectId;
  }

  /** Resolves the session principal from an access token or the refresh token itself. */
  async resolveSessionPrincipal(bearer: string | null, now: Date): Promise<SessionPrincipal> {
    if (!bearer) {
      throw new RefreshInvalidError('no bearer token was presented');
    }
    try {
      const claims = await verifyAccessToken(bearer, resolveJwtSecret(this.config));
      if (claims.kind === 'shop') {
        return { kind: 'shop', subjectId: claims.shopIdentityId };
      }
      return { kind: 'staff', subjectId: claims.staffUserId };
    } catch {
      const record = await this.deps.refreshStore.findByHash(hashRefreshToken(bearer));
      if (!record || record.revokedAt !== null || record.expiresAt.getTime() <= now.getTime()) {
        throw new RefreshInvalidError();
      }
      return record.subjectType === 'SHOP'
        ? { kind: 'shop', subjectId: record.subjectId, refreshHash: record.tokenHash, deviceId: record.deviceId }
        : { kind: 'staff', subjectId: record.subjectId, refreshHash: record.tokenHash, deviceId: record.deviceId };
    }
  }

  /* --------------------------- /v1/me --------------------------- */

  async getMe(claims: { kind: 'shop'; shopIdentityId: string; membershipId: string }): Promise<Record<string, unknown>> {
    const identity = await withTenantTransaction(this.db, null, async (trx) =>
      selectOneRow(trx, sql`select * from shop_identity where shop_identity_id = ${claims.shopIdentityId}`.compile(trx)), { allowPlatformOps: true });
    if (!identity) {
      throw Object.assign(new Error('no such identity'), apiError(404, 'NOT_FOUND'));
    }
    const membership = await this.deps.directory.findMembershipById(claims.membershipId);
    if (!membership || membership.shop_identity_id !== claims.shopIdentityId) {
      throw new MembershipNotFoundError();
    }
    return {
      identity: { id: claims.shopIdentityId, name: (identity.verified_name as string | null) ?? null },
      membership: {
        membership_id: membership.membership_id,
        tenant_id: membership.tenant_id,
        tier: membership.current_tier,
        status: membership.status,
      },
      store: { name: membership.shop_name, address: null },
      biometric_enabled: false,
      pin_set: identity.pin_hash !== null,
    };
  }

  /**
   * PUT /v1/me/pin: the current PIN is required once one is set; 6 digits
   * or PIN_WEAK. The api.md rate-limit table locks after five wrong
   * entries for 15 minutes (reset by one-time code), so the failure
   * counter and lock state on shop_identity are bumped through the
   * kernel's shared lockout rule; a locked identity is refused with
   * PIN_LOCKED before any hash work.
   */
  async putPin(claims: { shopIdentityId: string }, command: { current_pin?: string; new_pin: string }, now: Date): Promise<void> {
    validatePinFormat(command.new_pin);
    await withTenantTransaction(this.db, null, async (trx) => {
      const identity = await selectOneRow(trx, sql`select * from shop_identity where shop_identity_id = ${claims.shopIdentityId}`.compile(trx));
      if (!identity) {
        throw Object.assign(new Error('no such identity'), apiError(404, 'NOT_FOUND'));
      }
      if (identity.pin_hash !== null) {
        if (!command.current_pin) {
          throw Object.assign(new Error('current_pin is required once a PIN is set'), apiError(400, 'PIN_INVALID'));
        }
        const lock = {
          failedCount: (identity.pin_failed_count as number) ?? 0,
          lockedUntil: identity.pin_locked_until ? new Date(identity.pin_locked_until as string) : null,
        };
        if (isLocked(lock, now)) {
          throw new PinLockedError(lock.lockedUntil as Date);
        }
        try {
          await verifyPin(identity.pin_hash as string, command.current_pin);
        } catch (error) {
          const bumped = bumpLockout(lock, now, PIN_MAX_FAILURES, PIN_LOCK_MINUTES);
          // The outer transaction rolls back with the PIN_INVALID error, so
          // the counter bump needs its own transaction to survive it.
          await withTenantTransaction(this.db, null, async (bumpTrx) => {
            await bumpTrx.executeQuery(
              sql`update shop_identity set pin_failed_count = ${bumped.failedCount}, pin_locked_until = ${bumped.lockedUntil}
                  where shop_identity_id = ${claims.shopIdentityId}`.compile(bumpTrx),
            );
          }, { allowPlatformOps: true });
          throw error;
        }
      }
      const pinHash = await hashPin(command.new_pin);
      await trx.executeQuery(
        sql`update shop_identity set pin_hash = ${pinHash}, pin_set_at = ${now}, pin_failed_count = 0, pin_locked_until = null
            where shop_identity_id = ${claims.shopIdentityId}`.compile(trx),
      );
    }, { allowPlatformOps: true });
  }

  /** POST /v1/me/pin/reset: consumes the one-time code, then sets the PIN and clears any lock. */
  async resetPin(claims: { shopIdentityId: string }, command: { otp_request_id: string; code: string; new_pin: string }, now: Date): Promise<void> {
    validatePinFormat(command.new_pin);
    await withTenantTransaction(this.db, null, async (trx) => {
      const identity = await selectOneRow(trx, sql`select * from shop_identity where shop_identity_id = ${claims.shopIdentityId}`.compile(trx));
      if (!identity) {
        throw Object.assign(new Error('no such identity'), apiError(404, 'NOT_FOUND'));
      }
      const challenge = await selectOneRow(trx, sql`select * from otp_challenge where otp_id = ${command.otp_request_id}`.compile(trx));
      const purpose = challenge ? (challenge.purpose as string) : '';
      if (
        !challenge ||
        challenge.consumed_at !== null ||
        (purpose !== 'LOGIN' && purpose !== 'PIN_RESET') ||
        Buffer.compare(challenge.phone_hmac as Buffer, identity.phone_hmac as Buffer) !== 0
      ) {
        throw new OtpInvalidError('this one-time request does not match this identity');
      }
      if (new Date(challenge.expires_at as string).getTime() <= now.getTime()) {
        throw new OtpExpiredError();
      }
      await verifyOtp(challenge.code_hash as string, command.code);
      await trx.executeQuery(sql`update otp_challenge set consumed_at = ${now} where otp_id = ${command.otp_request_id}`.compile(trx));
      const pinHash = await hashPin(command.new_pin);
      await trx.executeQuery(
        sql`update shop_identity set pin_hash = ${pinHash}, pin_set_at = ${now}, pin_failed_count = 0, pin_locked_until = null
            where shop_identity_id = ${claims.shopIdentityId}`.compile(trx),
      );
    }, { allowPlatformOps: true });
  }

  /**
   * PUT /v1/me/devices/{device_id}: the payload is accepted and 204 is
   * returned. The device_token table is created by migration 0008 (the
   * support and reporting phase), so persistence is a named seam until
   * then; nothing is written here.
   */
  async putDevice(_claims: { shopIdentityId: string }, _deviceId: string, _command: { push_token?: string; biometric_enabled?: boolean }): Promise<void> {
    void _claims;
    void _deviceId;
    void _command;
  }
}
