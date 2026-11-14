import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';
import { DistributorsService } from './distributors.service';

/**
 * Distributor customer-code mapping (api.md section 10): GET/POST
 * /v1/shops/mappings over distributor_customer_map. The applied 0002
 * table has the natural key (tenant_id, distributor_id, customer_code)
 * and no surrogate id, so the mapping_id the api.md contract carries is
 * that composite as `${distributor_id}/${customer_code}`.
 */

/** Thrown when the (distributor, customer_code) mapping already exists; maps to MAPPING_EXISTS. */
export class MappingExistsError extends Error {
  constructor() {
    super('a mapping for this distributor and customer code already exists');
    this.name = 'MappingExistsError';
    return Object.assign(this, apiError(409, 'MAPPING_EXISTS'));
  }
}

export interface MappingCommand {
  readonly distributor_id: string;
  readonly customer_code: string;
  readonly membership_id: string;
}

export type MappingDecision = { ok: true } | { ok: false; error: MappingExistsError };

/**
 * The pure insert decision: a duplicate natural key refuses with
 * MAPPING_EXISTS before the caller writes anything.
 */
export function decideMappingInsert(existing: { readonly customer_code?: unknown } | undefined, command: MappingCommand): MappingDecision {
  if (existing !== undefined && existing.customer_code === command.customer_code) {
    return { ok: false, error: new MappingExistsError() };
  }
  return { ok: true };
}

/** The mapping row as the list endpoint returns it. */
export interface MappingRow {
  readonly mapping_id: string;
  readonly distributor_id: string;
  readonly customer_code: string;
  readonly membership_id: string;
  readonly distributor_code: string;
  readonly legal_name: string;
  readonly created_at: string;
}

function toMappingId(distributorId: string, customerCode: string): string {
  return `${distributorId}/${customerCode}`;
}

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

@Injectable()
export class MappingService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    private readonly distributors: DistributorsService,
  ) {}

  async listMappings(tenantId: string): Promise<{ items: MappingRow[] }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select m.distributor_id, m.customer_code, m.membership_id, m.created_at, da.code as distributor_code, da.legal_name
            from distributor_customer_map m
            join distributor d on d.tenant_id = m.tenant_id and d.distributor_id = m.distributor_id
            join distributor_account da on da.distributor_account_id = d.distributor_account_id
            where m.tenant_id = ${tenantId}
            order by m.created_at asc, m.customer_code asc`.compile(trx),
      );
      return {
        items: rows.map((row) => ({
          mapping_id: toMappingId(row.distributor_id as string, row.customer_code as string),
          distributor_id: row.distributor_id as string,
          customer_code: row.customer_code as string,
          membership_id: row.membership_id as string,
          distributor_code: row.distributor_code as string,
          legal_name: row.legal_name as string,
          created_at: new Date(row.created_at as string).toISOString(),
        })),
      };
    });
  }

  /**
   * POST /v1/shops/mappings: the distributor must belong to the tenant
   * and the membership must exist (both 404 otherwise), a duplicate
   * natural key is MAPPING_EXISTS, and the response carries the
   * requeued_lines count from the UNMAPPED requeue seam.
   */
  async createMapping(tenantId: string, actorId: string, command: MappingCommand): Promise<{ mapping_id: string; requeued_lines: number }> {
    await this.distributors.requireTenantDistributor(tenantId, command.distributor_id);
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const membership = await selectRows(
        trx,
        sql`select membership_id from shop_membership
            where tenant_id = ${tenantId} and membership_id = ${command.membership_id}`.compile(trx),
      );
      if (membership.length === 0) {
        throw Object.assign(new Error('no such membership'), apiError(404, 'NOT_FOUND'));
      }
      const existing = await selectRows(
        trx,
        sql`select customer_code from distributor_customer_map
            where tenant_id = ${tenantId} and distributor_id = ${command.distributor_id} and customer_code = ${command.customer_code}`.compile(trx),
      );
      const decision = decideMappingInsert(existing[0], command);
      if (!decision.ok) {
        throw decision.error;
      }
      await trx.executeQuery(
        sql`insert into distributor_customer_map (tenant_id, distributor_id, customer_code, membership_id, created_by)
            values (${tenantId}, ${command.distributor_id}, ${command.customer_code}, ${command.membership_id}, ${actorId})`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId,
        action: 'CREATE',
        subjectType: 'DISTRIBUTOR_CUSTOMER_MAP',
        subjectId: toMappingId(command.distributor_id, command.customer_code),
        detail: { ...command },
      });
      const requeuedLines = await this.requeueUnmappedLines(tenantId, command.distributor_id, command.customer_code);
      return { mapping_id: toMappingId(command.distributor_id, command.customer_code), requeued_lines: requeuedLines };
    });
  }

  /**
   * The UNMAPPED requeue seam (plan Facts): adding a mapping re-queues
   * the matching UNMAPPED distributor lines so they earn on the next
   * nightly run. The staged_line table arrives with migration 0005
   * (phase 4); until then the enqueue point is this ONE function and it
   * reports 0 queued lines. Phase 4 replaces the body, not the callers.
   */
  async requeueUnmappedLines(_tenantId: string, _distributorId: string, _customerCode: string): Promise<number> {
    void _tenantId;
    void _distributorId;
    void _customerCode;
    return 0;
  }
}
