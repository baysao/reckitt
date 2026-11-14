import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { EventPublisher } from '../../common/events/publish';
import { KyselyDatabase, KyselyTx, uuidv7, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { EVENT_PUBLISHER } from '../ledger/ledger.module';
import { applyTriggerOn, requireCampaignOn } from './campaigns.service';
import { LedgerService } from '../ledger/ledger.service';
import { apiError } from '../shared/api-boundary';

/**
 * Budget enforcement (spec section 7): the campaign's budget account is
 * funded at version approval (BUDGET_FUND from the issuer), every posting
 * path checks the budget INSIDE the budget account's lock window
 * (L-016), a posting that would take the budget below zero is CUT to the
 * remaining amount, the rest lands in over_budget_line with its place in
 * the fixed order, and the campaign moves to BUDGET_EXHAUSTED. A cap
 * raise pays the recorded lines as EARN_TOPUP in order_position order
 * until the new budget is used. Thresholds: 80% and 100% crossings
 * publish BudgetThresholdReached on the same transaction - crossing-based,
 * so no repeats.
 */

export interface BudgetGateOutcome {
  readonly postedPoints: number;
  readonly cut: boolean;
  readonly overBudgetLineId: string | null;
}

@Injectable()
export class BudgetService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    private readonly ledger: LedgerService,
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
  ) {}

  /**
   * The budget-aware EARN posting path (the phase 4 earn job calls this;
   * the suites drive it directly). Runs inside the caller's transaction:
   * locks the budget account, posts the full EARN when the budget
   * affords it, otherwise posts the remaining amount and records the
   * over-budget rest, then crosses the thresholds.
   */
  async postCampaignEarn(trx: KyselyTx, command: {
    tenantId: string;
    campaignId: string;
    membershipId: string;
    lineId: string;
    points: number;
    orderPosition: number;
    runDate: string;
    earn: { distributor: string; invoiceSeries: string; invoiceNo: string; line: string };
    correlationId?: string;
  }): Promise<BudgetGateOutcome> {
    const budget = await this.requireBudgetState(trx, command.tenantId, command.campaignId);
    // The budget gate is the reservation (L-014): one check, here, inside
    // the ledger's own account locks (ledger.earn locks the budget account
    // again in ascending order - the same order, so no deadlock). The
    // budget account's balance IS the remaining budget: it starts at the
    // cap (funded at approval) and every earn debits it.
    const remaining = Math.max(0, budget.balance);
    const posted = Math.min(command.points, remaining);
    const cut = posted < command.points;

    await this.ledger.earn(trx, {
      membershipId: command.membershipId,
      campaignId: command.campaignId,
      lineId: command.lineId,
      points: posted,
      explanation: { budget_cut: cut, order_position: command.orderPosition },
      distributor: command.earn.distributor,
      invoiceSeries: command.earn.invoiceSeries,
      invoiceNo: command.earn.invoiceNo,
      line: command.earn.line,
      correlationId: command.correlationId,
    });
    await this.recordEarned(trx, command.tenantId, command.campaignId, command.membershipId, command.runDate, posted);

    let overBudgetLineId: string | null = null;
    if (cut) {
      overBudgetLineId = command.lineId;
      const rest = command.points - posted;
      await trx.executeQuery(
        sql`insert into over_budget_line (tenant_id, campaign_id, line_id, run_date, order_position, membership_id, points_due, points_paid, status)
            values (${command.tenantId}, ${command.campaignId}, ${command.lineId}, ${command.runDate}::date, ${command.orderPosition},
                    ${command.membershipId}, ${rest}, 0, 'WAITING')
            on conflict (tenant_id, campaign_id, line_id) do update
            set points_due = over_budget_line.points_due + ${rest}, status = 'WAITING'`.compile(trx),
      );
      await applyTriggerOn(trx, command.tenantId, command.campaignId, 'exhaust');
    }
    await this.crossThresholds(trx, command.tenantId, command.campaignId, command.correlationId ?? uuidv7());
    return { postedPoints: posted, cut, overBudgetLineId };
  }

  /** The version's budget cap (the latest budget change's new_cap, else the approved version's). */
  private async requireCap(trx: KyselyTx, tenantId: string, campaignId: string): Promise<number> {
    const row = await trx.executeQuery(
      sql`select ccb.new_cap from campaign c
          join campaign_budget_change ccb on ccb.tenant_id = c.tenant_id and ccb.campaign_id = c.campaign_id
          where c.tenant_id = ${tenantId} and c.campaign_id = ${campaignId}
          order by ccb.budget_version desc limit 1`.compile(trx),
    );
    const change = row.rows[0] as { new_cap: string | number } | undefined;
    if (change) {
      return Number(change.new_cap);
    }
    const versionRow = await trx.executeQuery(
      sql`select v.budget_cap from campaign c
          join campaign_version v on v.tenant_id = c.tenant_id and v.campaign_id = c.campaign_id and v.version = c.live_version
          where c.tenant_id = ${tenantId} and c.campaign_id = ${campaignId}`.compile(trx),
    );
    const version = versionRow.rows[0] as { budget_cap: string | number } | undefined;
    if (!version) {
      throw Object.assign(new Error('the campaign has no approved version to budget against'), apiError(409, 'INVALID_TRANSITION'));
    }
    return Number(version.budget_cap);
  }

  private async requireBudgetState(trx: KyselyTx, tenantId: string, campaignId: string): Promise<{ balance: number; cap: number; used: number; accountId: string | null }> {
    const cap = await this.requireCap(trx, tenantId, campaignId);
    const row = await trx.executeQuery(
      sql`select c.budget_account_id, coalesce(ab.balance, 0) as balance from campaign c
          left join ledger_account la on la.tenant_id = c.tenant_id and la.account_id = c.budget_account_id
          left join account_balance ab on ab.tenant_id = la.tenant_id and ab.account_id = la.account_id
          where c.tenant_id = ${tenantId} and c.campaign_id = ${campaignId}`.compile(trx),
    );
    const state = row.rows[0] as { budget_account_id: string | null; balance: string | number } | undefined;
    if (!state) {
      throw Object.assign(new Error('no such campaign'), apiError(404, 'NOT_FOUND'));
    }
    const balance = Number(state.balance ?? 0);
    return { balance, cap, used: Math.max(0, cap - balance), accountId: state.budget_account_id };
  }

  /** Threshold crossings: 80% warns, 100% copies Finance (the payload carries percent, used, cap). */
  private async crossThresholds(trx: KyselyTx, tenantId: string, campaignId: string, correlationId: string): Promise<void> {
    const { cap, used } = await this.requireBudgetState(trx, tenantId, campaignId);
    const pct = cap > 0 ? (used / cap) * 100 : 0;
    if (pct >= 80) {
      await this.publisher.publish(trx, 'BudgetThresholdReached', { tenantId, correlationId, campaignId, percent: 80, used, cap });
    }
    if (pct >= 100) {
      await this.publisher.publish(trx, 'BudgetThresholdReached', { tenantId, correlationId, campaignId, percent: 100, used, cap });
    }
  }

  /**
   * A cap raise (the checker approved): the budget change row, a
   * BUDGET_FUND of the delta, then the WAITING/PARTLY_PAID lines paid as
   * EARN_TOPUP in order_position order until the new budget is used.
   * Called by staff.service's approve dispatch.
   */
  async applyBudgetRaise(tenantId: string, checkerId: string, approvalId: string, detail: { campaign_id?: string; new_cap?: number }): Promise<void> {
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaignId = detail.campaign_id;
      const newCap = detail.new_cap;
      if (!campaignId || !Number.isInteger(newCap) || (newCap ?? 0) <= 0) {
        throw Object.assign(new Error('the PROPOSE payload carries no new cap'), apiError(422, 'RULE_INVALID'));
      }
      const changes = await trx.executeQuery(
        sql`select coalesce(max(budget_version), 0) as top from campaign_budget_change ccb
            where ccb.tenant_id = ${tenantId} and ccb.campaign_id = ${campaignId}`.compile(trx),
      );
      const current = changes.rows[0] as { top: number };
      const budgetVersion = Number(current.top) + 1;
      const currentCap = Number.isFinite(current.top) && current.top > 0 ? await this.requireCap(trx, tenantId, campaignId) : null;
      await trx.executeQuery(
        sql`insert into campaign_budget_change (tenant_id, campaign_id, budget_version, new_cap, approval_id)
            values (${tenantId}, ${campaignId}, ${budgetVersion}, ${newCap}, ${approvalId})`.compile(trx),
      );
      const { used, balance, accountId } = await this.requireBudgetState(trx, tenantId, campaignId);
      if (accountId === null) {
        throw Object.assign(new Error('the campaign has no budget account to raise'), apiError(409, 'INVALID_TRANSITION'));
      }
      const baselineCap = currentCap ?? used;
      const delta = (newCap ?? 0) - baselineCap;
      if (delta > 0) {
        await this.ledger.fundBudget(trx, { campaignId, points: delta, requestId: approvalId, budgetVersion });
      }
      await writeBudgetAudit(trx, tenantId, checkerId, campaignId, { approval_id: approvalId, budget_version: budgetVersion, new_cap: newCap, delta });
      await this.payOverBudgetLines(trx, tenantId, campaignId, budgetVersion, newCap ?? 0, checkerId);
      const state = await requireCampaignOn(trx, tenantId, campaignId);
      if (state.status === 'BUDGET_EXHAUSTED' && balance + Math.max(0, delta) > 0) {
        await applyTriggerOn(trx, tenantId, campaignId, 'reactivate');
      }
    });
  }

  /** Pays WAITING/PARTLY_PAID lines in order_position order as EARN_TOPUP until the cap is used. */
  private async payOverBudgetLines(trx: KyselyTx, tenantId: string, campaignId: string, budgetVersion: number, cap: number, checkerId: string): Promise<void> {
    for (;;) {
      const { balance } = await this.requireBudgetState(trx, tenantId, campaignId);
      const remaining = balance;
      if (remaining <= 0) {
        return;
      }
      const rows = await trx.executeQuery(
        sql`select line_id, membership_id, points_due, points_paid from over_budget_line
            where tenant_id = ${tenantId} and campaign_id = ${campaignId} and status in ('WAITING','PARTLY_PAID')
            order by order_position limit 1`.compile(trx),
      );
      const line = rows.rows[0] as { line_id: string; membership_id: string; points_due: string | number; points_paid: string | number } | undefined;
      if (!line) {
        return;
      }
      const due = Number(line.points_due) - Number(line.points_paid);
      const paid = Math.min(due, remaining);
      if (paid <= 0) {
        return;
      }
      const original = await trx.executeQuery(
        sql`select idempotency_key from ledger_transaction
            where tenant_id = ${tenantId} and source_line_id = ${line.line_id} and txn_type = 'EARN'
            order by posted_at limit 1`.compile(trx),
      );
      const earnKey = (original.rows[0] as { idempotency_key: string } | undefined)?.idempotency_key;
      if (!earnKey) {
        throw Object.assign(new Error(`the over-budget line ${line.line_id} has no original EARN to top up`), apiError(409, 'INVALID_TRANSITION'));
      }
      await this.ledger.earnTopup(trx, {
        membershipId: line.membership_id,
        campaignId,
        lineId: line.line_id,
        points: paid,
        explanation: { budget_version: budgetVersion, over_budget: true },
        earnKeyValue: earnKey,
        budgetVersion,
        correlationId: checkerId,
      });
      const newPaid = Number(line.points_paid) + paid;
      const status = newPaid >= Number(line.points_due) ? 'PAID' : 'PARTLY_PAID';
      await trx.executeQuery(
        sql`update over_budget_line set points_paid = ${newPaid}, status = ${status}
            where tenant_id = ${tenantId} and campaign_id = ${campaignId} and line_id = ${line.line_id}`.compile(trx),
      );
      await this.recordEarned(trx, tenantId, campaignId, line.membership_id, null, paid);
    }
  }

  /** POST over-budget/decline (TM Checker): marks the open lines DECLINED with the shop-visible reason. */
  async declineOverBudget(tenantId: string, checkerId: string, campaignId: string, reason: string): Promise<{ declined: number }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const result = await trx.executeQuery(
        sql`update over_budget_line set status = 'DECLINED', decline_reason = ${reason}
            where tenant_id = ${tenantId} and campaign_id = ${campaignId} and status in ('WAITING','PARTLY_PAID')`.compile(trx),
      );
      await writeBudgetAudit(trx, tenantId, checkerId, campaignId, { declined: Number(result.numAffectedRows ?? 0), reason });
      return { declined: Number(result.numAffectedRows ?? 0) };
    });
  }

  /** The cap counters (campaign_earned): DAY/WEEK/MONTH windows keyed by the INVOICE date. */
  async recordEarned(trx: KyselyTx, tenantId: string, campaignId: string, membershipId: string, invoiceDate: string | null, points: number): Promise<void> {
    if (points === 0) {
      return;
    }
    const day = invoiceDate ?? new Date().toISOString().slice(0, 10);
    const weekStart = isoWeekStart(day);
    const monthStart = `${day.slice(0, 7)}-01`;
    for (const [windowKind, windowStart] of [['DAY', day], ['WEEK', weekStart], ['MONTH', monthStart]] as const) {
      await trx.executeQuery(
        sql`insert into campaign_earned (tenant_id, campaign_id, membership_id, window_kind, window_start, points)
            values (${tenantId}, ${campaignId}, ${membershipId}, ${windowKind}, ${windowStart}::date, ${points})
            on conflict (tenant_id, campaign_id, membership_id, window_kind, window_start)
            do update set points = campaign_earned.points + ${points}`.compile(trx),
      );
    }
  }
}

function isoWeekStart(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - (day - 1));
  return date.toISOString().slice(0, 10);
}

async function writeBudgetAudit(trx: KyselyTx, tenantId: string, actorId: string, campaignId: string, detail: Record<string, unknown>): Promise<void> {
  await writeTenantAudit(trx, {
    tenantId,
    actorId,
    action: 'BUDGET',
    subjectType: 'CAMPAIGN',
    subjectId: campaignId,
    detail,
  });
}
