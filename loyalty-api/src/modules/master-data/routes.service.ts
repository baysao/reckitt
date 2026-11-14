import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, uuidv7, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';

/**
 * Route plans (api.md section 10 GET/PUT /v1/routes/{rep_id}): route_plan
 * rows per rep per visit_date with the membership ids in visit order.
 * The applied 0002 table keys a plan on (tenant_id, rep_id, visit_date),
 * so the PUT upserts the days it is given and never destroys unlisted
 * dates (a past plan is history, not configuration). The weekly weekday
 * template rendering from api.md is a field-sales concern (phase 9) and
 * is not built here.
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RouteDayInput {
  readonly visit_date: string;
  readonly membership_ids: string[];
}

export interface RouteView {
  readonly rep_id: string;
  readonly days: RouteDayInput[];
}

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

/** The pure payload validation: every issue collected into one RULE_INVALID. */
export function validateRouteDays(days: readonly RouteDayInput[]): void {
  const issues: { field: string; issue: string }[] = [];
  days.forEach((day, index) => {
    const field = `days[${index}]`;
    if (!DATE_PATTERN.test(day.visit_date)) {
      issues.push({ field: `${field}.visit_date`, issue: 'must be a YYYY-MM-DD date' });
    }
    if (!Array.isArray(day.membership_ids) || day.membership_ids.some((id) => !UUID_PATTERN.test(id))) {
      issues.push({ field: `${field}.membership_ids`, issue: 'must be an array of membership uuids in visit order' });
    }
  });
  if (issues.length > 0) {
    throw Object.assign(new Error(`route rejected: ${issues.map((issue) => `${issue.field}: ${issue.issue}`).join('; ')}`), apiError(422, 'RULE_INVALID', issues));
  }
}

@Injectable()
export class RoutesService {
  constructor(@Inject(APP_DB) private readonly db: KyselyDatabase) {}

  async getRoute(tenantId: string, repId: string): Promise<RouteView> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select visit_date, membership_ids from route_plan
            where tenant_id = ${tenantId} and rep_id = ${repId}
            order by visit_date asc`.compile(trx),
      );
      return {
        rep_id: repId,
        days: rows.map((row) => ({ visit_date: row.visit_date as string, membership_ids: (row.membership_ids as string[]) ?? [] })),
      };
    });
  }

  /**
   * PUT /v1/routes/{rep_id}: the rep must hold a role in this tenant and
   * every membership id must exist here (a cross-tenant id is a
   * validation failure, not a 404 leak); then each day upserts its plan
   * row in visit order, audited once for the whole PUT.
   */
  async putRoute(tenantId: string, actorId: string, repId: string, days: readonly RouteDayInput[]): Promise<RouteView> {
    validateRouteDays(days);
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rep = await selectRows(
        trx,
        sql`select sr.staff_user_id from staff_role sr
            where sr.tenant_id = ${tenantId} and sr.staff_user_id = ${repId}`.compile(trx),
      );
      if (rep.length === 0) {
        throw Object.assign(new Error('no such rep in this tenant'), apiError(404, 'NOT_FOUND'));
      }
      const wanted = days.flatMap((day) => day.membership_ids);
      if (wanted.length > 0) {
        const known = await selectRows(
          trx,
          sql`select membership_id from shop_membership
              where tenant_id = ${tenantId} and membership_id = any(${wanted}::uuid[])`.compile(trx),
        );
        const knownIds = new Set(known.map((row) => row.membership_id as string));
        const missing = wanted.filter((id) => !knownIds.has(id));
        if (missing.length > 0) {
          throw Object.assign(new Error(`unknown membership ids: ${missing.slice(0, 5).join(', ')}`), apiError(422, 'RULE_INVALID', [
            { field: 'membership_ids', issue: `${missing.length} membership id(s) do not exist in this tenant` },
          ]));
        }
      }
      for (const day of days) {
        await trx.executeQuery(
          sql`insert into route_plan (tenant_id, route_plan_id, rep_id, visit_date, membership_ids, created_by)
              values (${tenantId}, ${uuidv7()}, ${repId}, ${day.visit_date}, ${day.membership_ids}, ${actorId})
              on conflict (tenant_id, rep_id, visit_date)
              do update set membership_ids = excluded.membership_ids, updated_at = now()`.compile(trx),
        );
      }
      await writeTenantAudit(trx, {
        tenantId,
        actorId,
        action: 'EDIT',
        subjectType: 'ROUTE_PLAN',
        subjectId: repId,
        detail: { days: days.map((day) => day.visit_date) },
      });
      return { rep_id: repId, days: days.map((day) => ({ visit_date: day.visit_date, membership_ids: day.membership_ids })) };
    });
  }
}
