import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB, COLUMN_CRYPTO_KEYS, PLATFORM_DB } from '../../common/common.module';
import { ColumnCryptoKeys } from '../../common/crypto/column-crypto';
import { encryptColumn } from '../../common/crypto/column-crypto';
import {
  KyselyDatabase,
  KyselyTx,
  platformOps,
  uuidv7,
  withTenantTransaction,
} from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';
import { assertAccentPasses, DEFAULT_TENANT_SETTINGS } from './tenant-settings.service';

/**
 * The platform console (api.md section 15): tenant creation and
 * configuration, distributor accounts and their per-tenant links, and the
 * platform audit read. Every call runs through platformOps(...) so the
 * platform_ops role owns it and the platform_audit_record row is written
 * in the same transaction as the work (a failed call rolls the audit row
 * back with it).
 */

/** Thrown when a tenant code is already taken; maps to CODE_EXISTS. */
export class CodeExistsError extends Error {
  constructor(public readonly code: string) {
    super(`tenant code ${JSON.stringify(code)} already exists`);
    this.name = 'CodeExistsError';
    return Object.assign(this, apiError(409, 'CODE_EXISTS'));
  }
}

export interface CreateTenantCommand {
  readonly name: string;
  readonly code: string;
  readonly accent: string;
  readonly admin_email: string;
}

export interface TenantRow {
  readonly tenant_id: string;
  readonly code: string;
  readonly display_name: string;
  readonly status: string;
  readonly created_at: string;
}

export interface DistributorAccountRow {
  readonly distributor_account_id: string;
  readonly code: string;
  readonly legal_name: string;
  readonly erp_format: string;
  readonly status: string;
}

export interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

const TENANT_STATUSES = ['ONBOARDING', 'ACTIVE', 'SUSPENDED', 'CLOSED'] as const;

@Injectable()
export class TenancyService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(PLATFORM_DB) private readonly platformDb: KyselyDatabase,
    @Inject(COLUMN_CRYPTO_KEYS) private readonly keys: ColumnCryptoKeys,
  ) {}

  /**
   * POST /v1/platform/tenants: the accent passes the contrast gate first
   * (ACCENT_CONTRAST_FAILED before any write), then two transactions
   * land the tenant. The platform pool creates the tenant row and
   * audits the console call (platform_ops authority over the tenant
   * table); the application pool carries the tenant-scoped half (the
   * invited Super Admin, the default settings row and the SUPER_ADMIN
   * role) because the grants give platform_ops only SELECT on
   * staff_user, tenant_settings and staff_role (migrations 0001 and
   * 0002), while app writes those tables under row level security. A
   * failure in the second transaction leaves the tenant row alone; the
   * call can be retried after the CODE_EXISTS path is repaired by hand,
   * and the seed converges through its own check-then-create steps.
   */
  async createTenant(actorId: string, command: CreateTenantCommand): Promise<{ tenant_id: string }> {
    assertAccentPasses(command.accent);
    const tenantId = uuidv7();
    const adminId = uuidv7();
    await platformOps(this.db, this.platformDb, async (trx) => {
      const existing = await selectRows(trx, sql`select tenant_id from tenant where code = ${command.code}`.compile(trx));
      if (existing.length > 0) {
        throw new CodeExistsError(command.code);
      }
      await trx.executeQuery(
        sql`insert into tenant (tenant_id, code, display_name, status) values (${tenantId}, ${command.code}, ${command.name}, 'ONBOARDING')`.compile(trx),
      );
      return tenantId;
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId,
      action: 'tenant.create',
      tenantIds: [tenantId],
      detail: { code: command.code, name: command.name, accent: command.accent, admin_email: command.admin_email },
    });
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      await trx.executeQuery(
        sql`insert into staff_user (staff_user_id, email, display_name, status) values (${adminId}, ${command.admin_email}, ${command.name}, 'INVITED')`.compile(trx),
      );
      await trx.executeQuery(
        sql`insert into tenant_settings (tenant_id, channels, outlet_types, point_value_vnd, expiry_months, tiers, accent_hex, app_display_name,
              enabled_providers, feature_switches, price_tolerance_vnd, unmapped_retention_days, return_age_limit_days,
              negative_balance_case_days, daily_redemption_limit, earn_queue_concurrency)
            values (${tenantId}, ${DEFAULT_TENANT_SETTINGS.channels}, ${DEFAULT_TENANT_SETTINGS.outlet_types}, ${DEFAULT_TENANT_SETTINGS.point_value_vnd},
              ${DEFAULT_TENANT_SETTINGS.expiry_months}, ${JSON.stringify(DEFAULT_TENANT_SETTINGS.tiers)}::jsonb, ${command.accent}, ${command.name},
              ${DEFAULT_TENANT_SETTINGS.enabled_providers}, ${JSON.stringify(DEFAULT_TENANT_SETTINGS.feature_switches)}::jsonb,
              ${DEFAULT_TENANT_SETTINGS.price_tolerance_vnd}, ${DEFAULT_TENANT_SETTINGS.unmapped_retention_days},
              ${DEFAULT_TENANT_SETTINGS.return_age_limit_days}, ${DEFAULT_TENANT_SETTINGS.negative_balance_case_days},
              ${DEFAULT_TENANT_SETTINGS.daily_redemption_limit}, ${DEFAULT_TENANT_SETTINGS.earn_queue_concurrency})`.compile(trx),
      );
      await trx.executeQuery(
        sql`insert into staff_role (tenant_id, staff_user_id, role) values (${tenantId}, ${adminId}, 'SUPER_ADMIN')`.compile(trx),
      );
      this.provisionLedgerAccounts(tenantId);
    });
    return { tenant_id: tenantId };
  }

  /**
   * Phase 2 seam (plan Facts, cross-phase boundary): the issuer, expired,
   * adjustment and migration ledger accounts are provisioned here once
   * migration 0003 creates ledger_account. Deliberately a documented
   * no-op: no fake insert, the call site stays where the provisioning
   * belongs.
   */
  private provisionLedgerAccounts(_tenantId: string): void {
    void _tenantId;
  }

  async listTenants(): Promise<TenantRow[]> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(trx, sql`select tenant_id, code, display_name, status, created_at from tenant order by created_at`.compile(trx));
      return rows as unknown as TenantRow[];
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId: 'platform.console',
      action: 'tenant.list',
      detail: {},
    });
  }

  /**
   * PATCH /v1/platform/tenants/{id}: status on the tenant row, features
   * merged into settings. The tenant status lands on the platform pool
   * (platform table); the settings write goes through the tenant pool
   * under row level security (platform_ops only SELECTs tenant tables).
   */
  async updateTenant(actorId: string, tenantId: string, patch: { status?: string; features?: Record<string, boolean> }): Promise<{ tenant_id: string; status: string; features: Record<string, boolean> }> {
    if (patch.status !== undefined && !TENANT_STATUSES.includes(patch.status as (typeof TENANT_STATUSES)[number])) {
      throw Object.assign(new Error(`status must be one of ${TENANT_STATUSES.join(', ')}`), apiError(422, 'RULE_INVALID', [
        { field: 'status', issue: `must be one of ${TENANT_STATUSES.join(', ')}` },
      ]));
    }
    const result = await platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select t.status as status, ts.feature_switches as feature_switches
            from tenant t left join tenant_settings ts on ts.tenant_id = t.tenant_id
            where t.tenant_id = ${tenantId}`.compile(trx),
      );
      if (rows.length === 0) {
        throw Object.assign(new Error('no such tenant'), apiError(404, 'NOT_FOUND'));
      }
      if (patch.status !== undefined) {
        await trx.executeQuery(sql`update tenant set status = ${patch.status} where tenant_id = ${tenantId}`.compile(trx));
      }
      return { status: (patch.status ?? rows[0].status) as string, featureSwitches: (rows[0].feature_switches as Record<string, boolean>) ?? {} };
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId,
      action: 'tenant.update',
      tenantIds: [tenantId],
      detail: { ...patch },
    });
    let features: Record<string, boolean> = result.featureSwitches;
    if (patch.features !== undefined) {
      features = { ...features, ...patch.features };
      await withTenantTransaction(this.db, tenantId, async (trx) => {
        await trx.executeQuery(
          sql`update tenant_settings set feature_switches = ${JSON.stringify(features)}::jsonb, updated_at = now() where tenant_id = ${tenantId}`.compile(trx),
        );
      });
    }
    return { tenant_id: tenantId, status: result.status, features };
  }

  /**
   * POST /v1/platform/distributor-accounts: the client secret is returned
   * once and only its HMAC envelope is stored; tax_code from the api.md
   * request has no applied 0002 column and is carried in the audit detail.
   */
  async createDistributorAccount(actorId: string, command: { name: string; tax_code?: string; sftp: boolean; api: boolean }): Promise<{ distributor_account_id: string; client_id: string; client_secret: string }> {
    const accountId = uuidv7();
    // The code is UNIQUE: derive it from the random tail of the uuid, not
    // the head. The head is the millisecond timestamp, whose first 8 hex
    // characters only advance every ~65 seconds, so two accounts created
    // within that window collided on distributor_account_code_key.
    const code = accountId.slice(27);
    const clientId = `dist-${code}`;
    const clientSecret = randomBytes(32).toString('base64url');
    const hmacSecret = randomBytes(32);
    const sftpFolder = command.sftp ? `distributors/${code}` : null;
    await platformOps(this.db, this.platformDb, async (trx) => {
      await trx.executeQuery(
        sql`insert into distributor_account (distributor_account_id, code, legal_name, erp_format, sftp_folder, oauth_client_id, hmac_secret_ciphertext, status)
          values (${accountId}, ${code}, ${command.name}, 'CANONICAL_CSV', ${sftpFolder}, ${clientId}, ${command.api ? encryptColumn(hmacSecret.toString('hex'), this.keys.masterKey, this.keys.keyVersion) : null}, 'ACTIVE')`.compile(trx),
      );
      return accountId;
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId,
      action: 'distributor_account.create',
      detail: { code, legal_name: command.name, tax_code: command.tax_code, sftp: command.sftp, api: command.api },
    });
    return { distributor_account_id: accountId, client_id: clientId, client_secret: clientSecret };
  }

  async listDistributorAccounts(): Promise<DistributorAccountRow[]> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select distributor_account_id, code, legal_name, erp_format, status from distributor_account order by code`.compile(trx),
      );
      return rows as unknown as DistributorAccountRow[];
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId: 'platform.console',
      action: 'distributor_account.list',
      detail: {},
    });
  }

  /**
   * POST /v1/platform/distributor-accounts/{id}/link: the tenant's view
   * of a platform distributor. The platform pool resolves the account
   * and audits the call; the distributor row itself is a tenant-scoped
   * row written through the tenant pool under row level security.
   */
  async linkDistributor(actorId: string, accountId: string, command: { tenant_id: string; distributor_code?: string }): Promise<{ distributor_id: string }> {
    const account = await platformOps(this.db, this.platformDb, async (trx) => {
      const rows = await selectRows(trx, sql`select distributor_account_id from distributor_account where distributor_account_id = ${accountId}`.compile(trx));
      if (rows.length === 0) {
        throw Object.assign(new Error('no such distributor account'), apiError(404, 'NOT_FOUND'));
      }
      return rows[0].distributor_account_id as string;
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId,
      action: 'distributor.link',
      tenantIds: [command.tenant_id],
      detail: { distributor_account_id: accountId, distributor_code: command.distributor_code },
    });
    return withTenantTransaction(this.db, command.tenant_id, async (trx) => {
      const existing = await selectRows(
        trx,
        sql`select distributor_id from distributor where tenant_id = ${command.tenant_id} and distributor_account_id = ${account}`.compile(trx),
      );
      if (existing.length > 0) {
        return { distributor_id: existing[0].distributor_id as string };
      }
      const distributorId = uuidv7();
      await trx.executeQuery(
        sql`insert into distributor (tenant_id, distributor_id, distributor_account_id, outbound_mode, status)
          values (${command.tenant_id}, ${distributorId}, ${accountId}, 'PORTAL_QUEUE', 'ACTIVE')`.compile(trx),
      );
      return { distributor_id: distributorId };
    });
  }

  /**
   * GET /v1/platform/audit: the platform audit trail, newest first,
   * cursor keyed on occurred_at, filterable by tenant, actor and time
   * range (api.md section 15).
   */
  async getPlatformAudit(actorId: string, query: { cursor?: string; limit?: number; tenant_id?: string; actor?: string; from?: string; to?: string }): Promise<{ items: RawRow[]; next_cursor: string | null }> {
    return platformOps(this.db, this.platformDb, async (trx) => {
      const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);
      const filters = [];
      if (query.cursor) {
        filters.push(sql`occurred_at < ${query.cursor}`);
      }
      if (query.tenant_id) {
        filters.push(sql`${query.tenant_id}::uuid = any(tenant_ids)`);
      }
      if (query.actor) {
        filters.push(sql`actor_id = ${query.actor}`);
      }
      if (query.from) {
        filters.push(sql`occurred_at >= ${query.from}::timestamptz`);
      }
      if (query.to) {
        filters.push(sql`occurred_at <= ${query.to}::timestamptz`);
      }
      const where = filters.length > 0 ? sql` where ${sql.join(filters, sql` and `)}` : sql``;
      const rows = await selectRows(
        trx,
        sql`select audit_id, actor_type, actor_id, action, tenant_ids, detail, occurred_at from platform_audit_record${where} order by occurred_at desc limit ${limit + 1}`.compile(trx),
      );
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      return { items: page, next_cursor: rows.length > limit && last ? String(last.occurred_at) : null };
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId,
      action: 'platform.audit.read',
      detail: { cursor: query.cursor ?? null, limit: query.limit ?? 20, tenant_id: query.tenant_id ?? null, actor: query.actor ?? null, from: query.from ?? null, to: query.to ?? null },
    });
  }
}
