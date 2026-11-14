import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, withTenantTransaction } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';

/**
 * Distributors (spec src/modules/master-data): the brand's view of the
 * platform distributor accounts. The customer-code mapping endpoints are
 * the only section 10 surface that needs it, so this service owns the
 * distributor resolution the mapping flow validates against; the intake
 * adapters arrive in phase 4 over the same rows.
 */

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

@Injectable()
export class DistributorsService {
  constructor(@Inject(APP_DB) private readonly db: KyselyDatabase) {}

  /**
   * Resolves a distributor of this tenant or refuses with 404 (api.md
   * section 1: a row from another tenant returns NOT_FOUND, never 403).
   * Returns the distributor_id on success.
   */
  async requireTenantDistributor(tenantId: string, distributorId: string): Promise<string> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select distributor_id from distributor
            where tenant_id = ${tenantId} and distributor_id = ${distributorId}`.compile(trx),
      );
      if (rows.length === 0) {
        throw Object.assign(new Error('no such distributor in this tenant'), apiError(404, 'NOT_FOUND'));
      }
      return rows[0].distributor_id as string;
    });
  }
}
