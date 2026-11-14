import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, withTenantTransaction } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';
import { evaluate } from '../rule-engine/evaluate';
import { CampaignVersion, StagedLine, Tier } from '../rule-engine/types';
import { CampaignsService } from './campaigns.service';

/**
 * The simulation (api.md section 7): POST /v1/campaigns/{id}/simulate
 * runs the real rule engine over a chosen invoice period and aggregates
 * shops, lines, points_total, budget_used_pct, by_rule[] and
 * sample_explanations[]. A period longer than 92 days is PERIOD_TOO_LONG.
 * Phase 3 has no intake: the lines are caller-supplied (the demo's seeded
 * sample period; the read-replica staged_line read arrives with phase 4's
 * real data).
 */

const MAX_PERIOD_DAYS = 92;

export interface SimulationInput {
  readonly version?: number;
  readonly invoice_from: string;
  readonly invoice_to: string;
  /** The sample period's staged lines with their invoice dates and tiers. */
  readonly samples: readonly { invoiceDate: string; membershipId: string; tierOnInvoiceDate: Tier; lines: readonly StagedLine[] }[];
}

export interface SimulationResult {
  readonly shops: number;
  readonly lines: number;
  readonly points_total: number;
  readonly budget_used_pct: number;
  readonly by_rule: { readonly rule: string; readonly points: number }[];
  readonly sample_explanations: readonly unknown[];
}

@Injectable()
export class SimulationService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    private readonly campaigns: CampaignsService,
  ) {}

  async simulate(tenantId: string, campaignId: string, input: SimulationInput): Promise<SimulationResult> {
    const from = Date.parse(input.invoice_from);
    const to = Date.parse(input.invoice_to);
    if (Number.isNaN(from) || Number.isNaN(to) || input.invoice_from > input.invoice_to) {
      throw Object.assign(new Error('invoice_from and invoice_to are ISO dates with invoice_to >= invoice_from'), apiError(422, 'RULE_INVALID'));
    }
    const days = Math.floor((to - from) / 86_400_000) + 1;
    if (days > MAX_PERIOD_DAYS) {
      throw Object.assign(new Error(`the period spans ${days} days; the maximum is ${MAX_PERIOD_DAYS}`), apiError(422, 'PERIOD_TOO_LONG'));
    }
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select c.can_stack, v.version, v.scope, v.starts_on, v.ends_on, v.grace_days, v.budget_cap,
              coalesce(ab.balance, 0) as budget_used
            from campaign c
            join campaign_version v on v.tenant_id = c.tenant_id and v.campaign_id = c.campaign_id
            left join ledger_account la on la.tenant_id = c.tenant_id and la.account_id = c.budget_account_id
            left join account_balance ab on ab.tenant_id = la.tenant_id and ab.account_id = la.account_id
            where c.tenant_id = ${tenantId} and c.campaign_id = ${campaignId}
              and v.version = ${input.version ?? sql`(select coalesce(max(version), 0) from campaign_version cv where cv.tenant_id = ${tenantId} and cv.campaign_id = ${campaignId})`}`.compile(trx),
      );
      const row = rows.rows[0] as
        | { version: number; scope: CampaignVersion['scope']; starts_on: string; ends_on: string; grace_days: number; budget_cap: string | number; budget_used: string | number }
        | undefined;
      if (!row) {
        throw Object.assign(new Error('no such campaign version'), apiError(404, 'NOT_FOUND'));
      }
      const ruleRows = (await trx.executeQuery(
        sql`select rule from campaign_rule
            where tenant_id = ${tenantId} and campaign_id = ${campaignId} and version = ${row.version}
            order by position`.compile(trx),
      )).rows as { rule: CampaignVersion['rules'][number] }[];
      // L-010: pg parses date columns as local-midnight Dates - normalize
      // to ISO strings before they reach the engine's string comparisons
      // and addDays.
      const toIso = (value: Date | string): string => (value instanceof Date
        ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
        : String(value).slice(0, 10));
      const campaignVersion: CampaignVersion = {
        campaignId,
        version: row.version,
        rules: ruleRows.map((r) => r.rule),
        scope: row.scope,
        startsOn: toIso(row.starts_on),
        endsOn: toIso(row.ends_on),
        graceDays: row.grace_days,
        stackable: true,
      };
      const budgetCap = Number(row.budget_cap);
      const budgetUsed = Number(row.budget_used ?? 0);

      let lineCount = 0;
      let pointsTotal = 0;
      const shops = new Set<string>();
      const byRule = new Map<string, number>();
      const sampleExplanations: unknown[] = [];
      for (const sample of input.samples) {
        const results = evaluate({
          campaignVersion,
          invoiceDate: sample.invoiceDate,
          lines: [...sample.lines],
          tierOnInvoiceDate: sample.tierOnInvoiceDate,
          earnedSoFar: { INVOICE: 0, DAY: 0, WEEK: 0, MONTH: 0, CAMPAIGN: 0 },
        });
        shops.add(sample.membershipId);
        for (const result of results) {
          lineCount += 1;
          pointsTotal += result.points;
          for (const ruleId of result.explanation.ruleIds) {
            byRule.set(ruleId, (byRule.get(ruleId) ?? 0) + result.points);
          }
          if (sampleExplanations.length < 5) {
            sampleExplanations.push(result.explanation);
          }
        }
      }
      return {
        shops: shops.size,
        lines: lineCount,
        points_total: pointsTotal,
        // budget_used = cap - remaining balance (the balance IS the remaining budget).
        budget_used_pct: budgetCap > 0 ? Math.round(((budgetCap - budgetUsed + pointsTotal) / budgetCap) * 100) : 0,
        by_rule: [...byRule.entries()].map(([rule, points]) => ({ rule, points })),
        sample_explanations: sampleExplanations,
      };
    });
  }
}
