import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB, PLATFORM_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, platformOps, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { vietnamDayString } from '../../common/tenancy/business-date';
import { apiError } from '../shared/api-boundary';

/**
 * SKU ownership (api.md section 10): GET/POST /v1/skus/ownership over
 * sku_tenant_owner with the platform sku catalogue as authority. The sku
 * table is a platform table the app role may only read, so a new sku row
 * is created through platformOps(...) (console authority, audited on the
 * platform pool). The unique index sku_one_owner allows one active owner
 * per sku; the decision core refuses a second claim with
 * SKU_OWNED_BY_OTHER and never names the other tenant.
 */

/** Thrown when another tenant already owns the sku; the message and detail never name that tenant. */
export class SkuOwnedByOtherError extends Error {
  constructor() {
    super('this sku is owned by another tenant');
    this.name = 'SkuOwnedByOtherError';
    return Object.assign(this, apiError(409, 'SKU_OWNED_BY_OTHER'));
  }
}

export interface OwnershipCommand {
  readonly sku: string;
  readonly name?: string;
  readonly barcode?: string;
  readonly owned: boolean;
}

export type OwnershipDecision =
  | { action: 'claim' }
  | { action: 'relinquish' }
  | { action: 'noop'; tenant_owned: boolean };

/**
 * The pure claim decision over the ACTIVE owner row (valid_to is null).
 * owned=true claims or is a no-op when this tenant already owns;
 * another tenant's active ownership refuses with SKU_OWNED_BY_OTHER.
 * owned=false closes this tenant's active row, or is a no-op either way
 * (the response only states this tenant's own state, so no other tenant
 * is ever named).
 */
export function decideOwnershipClaim(activeOwnerTenantId: string | undefined, myTenantId: string, owned: boolean): OwnershipDecision {
  if (owned) {
    if (activeOwnerTenantId === undefined) {
      return { action: 'claim' };
    }
    if (activeOwnerTenantId === myTenantId) {
      return { action: 'noop', tenant_owned: true };
    }
    throw new SkuOwnedByOtherError();
  }
  if (activeOwnerTenantId === myTenantId) {
    return { action: 'relinquish' };
  }
  return { action: 'noop', tenant_owned: false };
}

export interface OwnershipRow {
  readonly sku: string;
  readonly name: string;
  readonly barcode: string | null;
  readonly tenant_owned: boolean;
  readonly valid_from: string;
  readonly valid_to: string | null;
}

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

@Injectable()
export class SkuOwnershipService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(PLATFORM_DB) private readonly platformDb: KyselyDatabase,
  ) {}

  /** GET /v1/skus/ownership: this tenant's ownership rows joined to the platform catalogue. */
  async listOwnership(tenantId: string): Promise<{ items: OwnershipRow[] }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select o.sku_code, o.valid_from, o.valid_to, s.name, s.barcode
            from sku_tenant_owner o
            join sku s on s.sku_code = o.sku_code
            where o.tenant_id = ${tenantId}
            order by o.sku_code asc, o.valid_from desc`.compile(trx),
      );
      return {
        items: rows.map((row) => ({
          sku: row.sku_code as string,
          name: row.name as string,
          barcode: (row.barcode as string | null) ?? null,
          tenant_owned: true,
          valid_from: row.valid_from as string,
          valid_to: (row.valid_to as string | null) ?? null,
        })),
      };
    });
  }

  /**
   * POST /v1/skus/ownership: one platformOps call reads (and, when the
   * sku is new, creates) the platform row, then the pure decision runs
   * and the tenant-scoped write lands on the application pool with its
   * audit row. valid_from is today's business date in Asia/Ho_Chi_Minh.
   */
  async setOwnership(tenantId: string, actorId: string, command: OwnershipCommand): Promise<{ sku: string; tenant_owned: boolean }> {
    const skuCode = command.sku;
    // The audit detail carries the command facts (the created flag is not
    // knowable before fn runs; a created platform row is itself evidence
    // in the catalogue).
    const activeOwnerTenantId = await platformOps(this.db, this.platformDb, async (trx) => {
      const skuRows = await selectRows(trx, sql`select sku_code from sku where sku_code = ${skuCode}`.compile(trx));
      if (skuRows.length === 0) {
        await trx.executeQuery(
          sql`insert into sku (sku_code, name, barcode) values (${skuCode}, ${command.name ?? skuCode}, ${command.barcode ?? null})`.compile(trx),
        );
      }
      const ownerRows = await selectRows(
        trx,
        sql`select tenant_id from sku_tenant_owner where sku_code = ${skuCode} and valid_to is null limit 1`.compile(trx),
      );
      return ownerRows.length > 0 ? (ownerRows[0].tenant_id as string) : undefined;
    }, {
      actorType: 'PLATFORM_OPERATOR',
      actorId,
      action: 'sku.console',
      tenantIds: [tenantId],
      detail: { sku: skuCode, name: command.name ?? null, barcode: command.barcode ?? null, owned: command.owned },
    });
    const decision = decideOwnershipClaim(activeOwnerTenantId, tenantId, command.owned);
    const validFrom = vietnamDayString(new Date());
    if (decision.action === 'claim') {
      await withTenantTransaction(this.db, tenantId, async (trx) => {
        await trx.executeQuery(
          // Re-claiming a sku this tenant owned and relinquished on the same
          // business day re-opens the closed row instead of colliding on the
          // (tenant_id, sku_code, valid_from) primary key.
          sql`insert into sku_tenant_owner (tenant_id, sku_code, valid_from) values (${tenantId}, ${skuCode}, ${validFrom})
              on conflict (tenant_id, sku_code, valid_from) do update set valid_to = null`.compile(trx),
        );
        await writeTenantAudit(trx, {
          tenantId,
          actorId,
          action: 'CREATE',
          subjectType: 'SKU_TENANT_OWNER',
          subjectId: skuCode,
          detail: { sku: skuCode, valid_from: validFrom },
        });
      });
      return { sku: skuCode, tenant_owned: true };
    }
    if (decision.action === 'relinquish') {
      await withTenantTransaction(this.db, tenantId, async (trx) => {
        await trx.executeQuery(
          sql`update sku_tenant_owner set valid_to = ${validFrom} where tenant_id = ${tenantId} and sku_code = ${skuCode} and valid_to is null`.compile(trx),
        );
        await writeTenantAudit(trx, {
          tenantId,
          actorId,
          action: 'EDIT',
          subjectType: 'SKU_TENANT_OWNER',
          subjectId: skuCode,
          detail: { sku: skuCode, valid_to: validFrom },
        });
      });
      return { sku: skuCode, tenant_owned: false };
    }
    return { sku: skuCode, tenant_owned: decision.tenant_owned };
  }
}
