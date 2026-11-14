import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, uuidv7, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { EventPublisher } from '../../common/events/publish';
import { apiError } from '../shared/api-boundary';
import { LedgerService } from '../ledger/ledger.service';
import { EVENT_PUBLISHER } from '../ledger/ledger.module';
import { forCampaign } from '../ledger/accounts';
import { BudgetService } from './budget.service';
import { CampaignOverlap, findOverlaps, CampaignScope } from './conflict-check';

/**
 * Campaigns (spec src/modules/campaigns; api.md section 7): the campaign
 * aggregate, its immutable versions, the lifecycle state machine and the
 * maker-checker submission. The state table is DATA (spec campaigns module
 * section, verbatim) - a transition not in the table is refused with
 * INVALID_TRANSITION, and the triggers the budget service (03-03) and the
 * scheduler (phase 5) drive go through the same table. Plan 03-03 adds
 * budget-raise, simulate and the over-budget decline; the nightly
 * earn/return jobs arrive with phase 4.
 */

export type CampaignStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'BUDGET_EXHAUSTED'
  | 'PAUSED'
  | 'ENDED'
  | 'CLOSED'
  | 'REJECTED';

export type CampaignTrigger =
  | 'submit'
  | 'approve'
  | 'reject'
  | 'edit'
  | 'activate'
  | 'exhaust'
  | 'reactivate'
  | 'pause'
  | 'resume'
  | 'end'
  | 'close';

/**
 * The spec's state table, verbatim. resume keeps both targets here and the
 * service decides between them by the budget (the state follows the
 * budget); every other row is one target.
 */
export const CAMPAIGN_TRANSITIONS: Readonly<Record<CampaignStatus, Partial<Record<CampaignTrigger, readonly CampaignStatus[]>>>> = {
  DRAFT: { submit: ['PENDING_APPROVAL'], edit: ['DRAFT'] },
  PENDING_APPROVAL: { approve: ['APPROVED'], reject: ['REJECTED'] },
  REJECTED: { edit: ['DRAFT'] },
  APPROVED: { activate: ['ACTIVE'] },
  ACTIVE: { exhaust: ['BUDGET_EXHAUSTED'], pause: ['PAUSED'], end: ['ENDED'] },
  BUDGET_EXHAUSTED: { reactivate: ['ACTIVE'], pause: ['PAUSED'], end: ['ENDED'] },
  PAUSED: { resume: ['ACTIVE', 'BUDGET_EXHAUSTED'], end: ['ENDED'] },
  ENDED: { close: ['CLOSED'] },
  CLOSED: {},
};

/**
 * The state-table functions the budget service reuses on its own
 * transactions: an unlisted (from, trigger) is refused, and a trigger with
 * several targets needs the caller's pick (resume follows the budget).
 */
export function nextCampaignStatus(from: CampaignStatus, trigger: CampaignTrigger, pick?: CampaignStatus): CampaignStatus {
  const targets = CAMPAIGN_TRANSITIONS[from]?.[trigger];
  if (!targets || targets.length === 0) {
    throw new InvalidTransitionError(from, trigger);
  }
  if (pick) {
    if (!targets.includes(pick)) {
      throw new InvalidTransitionError(from, trigger);
    }
    return pick;
  }
  if (targets.length > 1) {
    throw new InvalidTransitionError(from, trigger);
  }
  return targets[0]!;
}

/** Loads the campaign row (404 when absent). */
export async function requireCampaignOn(trx: KyselyTx, tenantId: string, campaignId: string): Promise<CampaignRow> {
  const rows = await trx.executeQuery(
    sql`select campaign_id, name, status, can_stack, live_version, budget_account_id from campaign
        where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
  );
  const row = rows.rows[0] as CampaignRow | undefined;
  if (!row) {
    throw Object.assign(new Error('no such campaign'), apiError(404, 'NOT_FOUND'));
  }
  return row;
}

/** Applies one trigger on the caller's transaction, with an optional pick for multi-target rows. */
export async function applyTriggerOn(trx: KyselyTx, tenantId: string, campaignId: string, trigger: CampaignTrigger, pick?: CampaignStatus): Promise<CampaignRow> {
  const campaign = await requireCampaignOn(trx, tenantId, campaignId);
  const to = nextCampaignStatus(campaign.status, trigger, pick);
  await trx.executeQuery(
    sql`update campaign set status = ${to} where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
  );
  return { ...campaign, status: to };
}

/** Thrown when a transition is not in the state table (409). */
export class InvalidTransitionError extends Error {
  constructor(public readonly from: CampaignStatus, public readonly trigger: CampaignTrigger) {
    super(`a ${from} campaign cannot ${trigger}`);
    this.name = 'InvalidTransitionError';
    return Object.assign(this, apiError(409, 'INVALID_TRANSITION'));
  }
}

/** Thrown when a non-DRAFT/REJECTED campaign's version is edited (409). */
export class NotEditableError extends Error {
  constructor(public readonly status: CampaignStatus) {
    super(`a ${status} campaign's version cannot be edited; an edit creates a new version through approval`);
    this.name = 'NotEditableError';
    return Object.assign(this, apiError(409, 'NOT_EDITABLE'));
  }
}

/** Thrown when a create/edit body breaks the section 6/7 shapes (422). */
export class CampaignRuleInvalidError extends Error {
  constructor(details: readonly { field: string; issue: string }[]) {
    super(`campaign rejected: ${details.map((d) => `${d.field}: ${d.issue}`).join('; ')}`);
    this.name = 'CampaignRuleInvalidError';
    return Object.assign(this, apiError(422, 'RULE_INVALID', details));
  }
}

/** The spec's six rule kinds (rule-engine module section); a new kind is a spec change. */
const RULE_KINDS = ['TIERED_SPEND', 'FIXED_RATE', 'SKU_BONUS', 'COMBO_BONUS', 'TIER_MULTIPLIER', 'CAP'] as const;

export interface CampaignDraftBody {
  readonly name: string;
  readonly period: { readonly starts_on: string; readonly ends_on: string };
  readonly scope: CampaignScope;
  readonly rules: readonly { kind: string; [key: string]: unknown }[];
  readonly stacking: boolean;
  readonly budget: number;
  readonly grace_days?: number;
}

export interface CampaignRow {
  readonly campaign_id: string;
  readonly name: string;
  readonly status: CampaignStatus;
  readonly can_stack: boolean;
  readonly live_version: number | null;
  readonly budget_account_id: string | null;
}

interface CampaignVersionRow {
  readonly version: number;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly grace_days: number;
  readonly price_basis: string;
  readonly scope: CampaignScope;
  readonly caps: Record<string, unknown>;
  readonly budget_cap: string | number;
  readonly approved_at: Date | string | null;
}

function validateDraft(body: CampaignDraftBody): void {
  const details: { field: string; issue: string }[] = [];
  if (typeof body.name !== 'string' || body.name.trim() === '') {
    details.push({ field: 'name', issue: 'a non-empty name is required' });
  }
  const startsOn = Date.parse(String(body.period?.starts_on ?? ''));
  const endsOn = Date.parse(String(body.period?.ends_on ?? ''));
  if (Number.isNaN(startsOn) || Number.isNaN(endsOn) || body.period.starts_on > body.period.ends_on) {
    details.push({ field: 'period', issue: 'starts_on and ends_on are ISO dates with ends_on >= starts_on' });
  }
  if (!Array.isArray(body.rules) || body.rules.length === 0 || body.rules.some((rule) => !rule || !RULE_KINDS.includes(rule.kind as (typeof RULE_KINDS)[number]))) {
    details.push({ field: 'rules', issue: `a non-empty rules array with kinds ${RULE_KINDS.join(', ')} is required` });
  }
  if (!Number.isInteger(body.budget) || body.budget <= 0) {
    details.push({ field: 'budget', issue: 'budget must be a positive integer (points)' });
  }
  if (body.grace_days !== undefined && (!Number.isInteger(body.grace_days) || body.grace_days < 0 || body.grace_days > 30)) {
    details.push({ field: 'grace_days', issue: 'grace_days must be an integer between 0 and 30' });
  }
  if (details.length > 0) {
    throw new CampaignRuleInvalidError(details);
  }
}

@Injectable()
export class CampaignsService {
  private budget?: BudgetService;

  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    private readonly ledger: LedgerService,
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
  ) {}

  /** The budget service - set by the module after construction (a setter breaks the Budget->Campaigns->Budget cycle). */
  setBudget(budget: BudgetService): void {
    this.budget = budget;
  }

  /** The state table, as a function: an unlisted (from, trigger) is refused. */
  nextStatus(from: CampaignStatus, trigger: CampaignTrigger, allowed?: readonly CampaignStatus[]): CampaignStatus {
    const targets = CAMPAIGN_TRANSITIONS[from]?.[trigger];
    if (!targets || targets.length === 0) {
      throw new InvalidTransitionError(from, trigger);
    }
    if (allowed && !targets.every((target) => allowed.includes(target))) {
      throw new InvalidTransitionError(from, trigger);
    }
    if (allowed) {
      const pick = targets.find((target) => allowed.includes(target));
      if (!pick) {
        throw new InvalidTransitionError(from, trigger);
      }
      return pick;
    }
    if (targets.length > 1) {
      throw new InvalidTransitionError(from, trigger);
    }
    return targets[0]!;
  }

  private async requireCampaign(trx: KyselyTx, tenantId: string, campaignId: string): Promise<CampaignRow> {
    const rows = await trx.executeQuery(
      sql`select campaign_id, name, status, can_stack, live_version, budget_account_id from campaign
          where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
    );
    const row = rows.rows[0] as CampaignRow | undefined;
    if (!row) {
      throw Object.assign(new Error('no such campaign'), apiError(404, 'NOT_FOUND'));
    }
    return row;
  }

  private async transition(trx: KyselyTx, tenantId: string, campaignId: string, trigger: CampaignTrigger, allowed?: readonly CampaignStatus[]): Promise<CampaignRow> {
    const campaign = await this.requireCampaign(trx, tenantId, campaignId);
    const to = this.nextStatus(campaign.status, trigger, allowed);
    await trx.executeQuery(
      sql`update campaign set status = ${to} where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
    );
    return { ...campaign, status: to };
  }

  private async insertVersion(trx: KyselyTx, tenantId: string, campaignId: string, body: CampaignDraftBody): Promise<number> {
    const top = await trx.executeQuery(
      sql`select coalesce(max(version), 0) as top from campaign_version where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
    );
    const version = Number((top.rows[0] as { top: number }).top) + 1;
    await trx.executeQuery(
      sql`insert into campaign_version (tenant_id, campaign_id, version, starts_on, ends_on, grace_days, price_basis, scope, caps, budget_cap)
          values (${tenantId}, ${campaignId}, ${version}, ${body.period.starts_on}::date, ${body.period.ends_on}::date,
                  ${body.grace_days ?? 7}, 'PRE_TAX', ${JSON.stringify(body.scope ?? {})}::jsonb, '{}'::jsonb, ${body.budget})`.compile(trx),
    );
    for (const [position, rule] of body.rules.entries()) {
      await trx.executeQuery(
        sql`insert into campaign_rule (tenant_id, campaign_id, version, rule_id, position, rule)
            values (${tenantId}, ${campaignId}, ${version}, ${`rule-${position + 1}`}, ${position + 1}, ${JSON.stringify(rule)}::jsonb)`.compile(trx),
      );
    }
    return version;
  }

  /** POST /v1/campaigns (TM Maker): the campaign and its first DRAFT version. */
  async createCampaign(tenantId: string, makerId: string, body: CampaignDraftBody): Promise<{ campaign_id: string; version: number; status: 'DRAFT' }> {
    validateDraft(body);
    const campaignId = uuidv7();
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      await trx.executeQuery(
        sql`insert into campaign (tenant_id, campaign_id, name, status, can_stack)
            values (${tenantId}, ${campaignId}, ${body.name}, 'DRAFT', ${body.stacking === true})`.compile(trx),
      );
      await this.insertVersion(trx, tenantId, campaignId, body);
      await writeTenantAudit(trx, {
        tenantId,
        actorId: makerId,
        action: 'CREATE',
        subjectType: 'CAMPAIGN',
        subjectId: campaignId,
        detail: { name: body.name, version: 1 },
      });
    });
    return { campaign_id: campaignId, version: 1, status: 'DRAFT' };
  }

  /** GET /v1/campaigns: newest first, optional status filter, cursor on created order. */
  async listCampaigns(tenantId: string, query: { cursor?: string; limit?: number; status?: string }): Promise<{ items: Record<string, unknown>[]; next_cursor: string | null }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);
      const filters = [sql`c.tenant_id = ${tenantId}`];
      if (query.status) {
        filters.push(sql`c.status = ${query.status}`);
      }
      if (query.cursor) {
        filters.push(sql`c.campaign_id > ${query.cursor}::uuid`);
      }
      const rows = await trx.executeQuery(
        sql`select c.campaign_id, c.name, c.status, c.can_stack, c.live_version,
              v.starts_on, v.ends_on, v.budget_cap,
              coalesce(ab.balance, 0) as used
            from campaign c
            left join campaign_version v on v.tenant_id = c.tenant_id and v.campaign_id = c.campaign_id and v.version = c.live_version
            left join ledger_account la on la.tenant_id = c.tenant_id and la.account_id = c.budget_account_id
            left join account_balance ab on ab.tenant_id = la.tenant_id and ab.account_id = la.account_id
            where ${sql.join(filters, sql` and `)}
            order by c.campaign_id limit ${limit + 1}`.compile(trx),
      );
      const page = rows.rows as Record<string, unknown>[];
      const items = page.slice(0, limit).map((row) => ({
        campaign_id: row.campaign_id,
        name: row.name,
        status: row.status,
        period: row.starts_on ? { starts_on: row.starts_on, ends_on: row.ends_on } : null,
        budget: row.budget_cap !== null && row.budget_cap !== undefined ? Number(row.budget_cap) : null,
        used: Number(row.used ?? 0),
        used_pct: row.budget_cap ? Math.round((Number(row.used ?? 0) / Number(row.budget_cap)) * 100) : 0,
      }));
      const last = page[page.length - 1];
      return { items, next_cursor: page.length > limit && last ? String(last.campaign_id) : null };
    });
  }

  /** GET /v1/campaigns/{id}: the campaign, its versions and the overlap warning. */
  async getCampaign(tenantId: string, campaignId: string): Promise<Record<string, unknown>> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaign = await this.requireCampaign(trx, tenantId, campaignId);
      const versions = (
        (await trx.executeQuery(
          sql`select version, starts_on, ends_on, grace_days, price_basis, scope, caps, budget_cap, approved_at
              from campaign_version where tenant_id = ${tenantId} and campaign_id = ${campaignId} order by version`.compile(trx),
        )).rows as unknown as CampaignVersionRow[]
      ).map((row) => ({
        version: row.version,
        starts_on: row.starts_on,
        ends_on: row.ends_on,
        grace_days: row.grace_days,
        price_basis: row.price_basis,
        scope: row.scope,
        caps: row.caps,
        budget_cap: Number(row.budget_cap),
        approved_at: row.approved_at,
      }));
      const live = versions.find((v) => v.version === campaign.live_version) ?? versions[versions.length - 1];
      const others = (
        (await trx.executeQuery(
          sql`select c.campaign_id, c.name, c.status, v.scope, v.starts_on, v.ends_on
              from campaign c
              join campaign_version v on v.tenant_id = c.tenant_id and v.campaign_id = c.campaign_id and v.version = coalesce(c.live_version, 1)
              where c.tenant_id = ${tenantId} and c.status in ('DRAFT','PENDING_APPROVAL','APPROVED','ACTIVE','BUDGET_EXHAUSTED','PAUSED')`.compile(trx),
        )).rows as unknown as { campaign_id: string; name: string; status: string; scope: CampaignScope; starts_on: string; ends_on: string }[]
      ).map((row) => ({
        campaignId: row.campaign_id,
        name: row.name,
        status: row.status,
        scope: row.scope,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
      }));
      const overlaps: CampaignOverlap[] = live
        ? findOverlaps({ campaignId, scope: live.scope, startsOn: live.starts_on, endsOn: live.ends_on }, others)
        : [];
      return { campaign, versions, overlaps };
    });
  }

  /**
   * PUT /v1/campaigns/{id}/draft (TM Maker): an edit is a NEW version that
   * goes through approval again; only a DRAFT or REJECTED campaign accepts
   * it (NOT_EDITABLE otherwise), and a REJECTED campaign returns to DRAFT
   * (the state table's edit edge).
   */
  async draftVersion(tenantId: string, makerId: string, campaignId: string, body: CampaignDraftBody): Promise<{ version: number; status: 'DRAFT' }> {
    validateDraft(body);
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaign = await this.requireCampaign(trx, tenantId, campaignId);
      if (campaign.status !== 'DRAFT' && campaign.status !== 'REJECTED') {
        throw new NotEditableError(campaign.status);
      }
      const version = await this.insertVersion(trx, tenantId, campaignId, body);
      const to = this.nextStatus(campaign.status, 'edit');
      await trx.executeQuery(sql`update campaign set status = ${to} where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx));
      await writeTenantAudit(trx, {
        tenantId,
        actorId: makerId,
        action: 'CREATE',
        subjectType: 'CAMPAIGN_VERSION',
        subjectId: campaignId,
        detail: { campaign_id: campaignId, version },
      });
      return { version, status: 'DRAFT' as const };
    });
  }

  /**
   * POST /v1/campaigns/{id}/submit (TM Maker): the DRAFT version goes to
   * PENDING_APPROVAL through an approval row (the tenant-settings pattern:
   * the PROPOSE audit row carries the payload).
   */
  async submitVersion(tenantId: string, makerId: string, campaignId: string, version: number | undefined): Promise<{ approval_id: string; status: 'PENDING_APPROVAL' }> {
    const approvalId = uuidv7();
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaign = await this.requireCampaign(trx, tenantId, campaignId);
      const targetVersion = version ?? campaign.live_version ?? (await this.topVersion(trx, tenantId, campaignId));
      await this.transition(trx, tenantId, campaignId, 'submit');
      const versions = await trx.executeQuery(
        sql`select coalesce(max(subject_version), 0) as top from approval
            where tenant_id = ${tenantId} and subject_type = 'CAMPAIGN_VERSION' and subject_id = ${campaignId}`.compile(trx),
      );
      const subjectVersion = Number((versions.rows[0] as { top: number }).top) + 1;
      await trx.executeQuery(
        sql`insert into approval (tenant_id, approval_id, subject_type, subject_id, subject_version, maker_id, status, created_by)
            values (${tenantId}, ${approvalId}, 'CAMPAIGN_VERSION', ${campaignId}, ${subjectVersion}, ${makerId}, 'PENDING', ${makerId})`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId: makerId,
        action: 'PROPOSE',
        subjectType: 'CAMPAIGN_VERSION',
        subjectId: campaignId,
        detail: { approval_id: approvalId, kind: 'CAMPAIGN_VERSION', campaign_id: campaignId, version: targetVersion },
      });
    });
    return { approval_id: approvalId, status: 'PENDING_APPROVAL' };
  }

  private async topVersion(trx: KyselyTx, tenantId: string, campaignId: string): Promise<number> {
    const top = await trx.executeQuery(
      sql`select max(version) as top from campaign_version where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
    );
    return Number((top.rows[0] as { top: number | null }).top ?? 0);
  }

  /**
   * POST /v1/campaigns/{id}/budget-raise (TM Maker): the maker's side of
   * the raise - the approval row with the BUDGET_CHANGE payload;
   * the checker's approval applies it (BudgetService.applyBudgetRaise
   * through applyApprovedChange's dispatch).
   */
  async submitBudgetRaise(tenantId: string, makerId: string, campaignId: string, newCap: number, reason: string): Promise<{ approval_id: string }> {
    const approvalId = uuidv7();
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      await requireCampaignOn(trx, tenantId, campaignId);
      const versions = await trx.executeQuery(
        sql`select coalesce(max(subject_version), 0) as top from approval
            where tenant_id = ${tenantId} and subject_type = 'BUDGET_CHANGE' and subject_id = ${campaignId}`.compile(trx),
      );
      const subjectVersion = Number((versions.rows[0] as { top: number }).top) + 1;
      await trx.executeQuery(
        sql`insert into approval (tenant_id, approval_id, subject_type, subject_id, subject_version, maker_id, status, created_by)
            values (${tenantId}, ${approvalId}, 'BUDGET_CHANGE', ${campaignId}, ${subjectVersion}, ${makerId}, 'PENDING', ${makerId})`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId: makerId,
        action: 'PROPOSE',
        subjectType: 'BUDGET_CHANGE',
        subjectId: campaignId,
        detail: { approval_id: approvalId, kind: 'BUDGET_CHANGE', campaign_id: campaignId, new_cap: newCap, reason },
      });
    });
    return { approval_id: approvalId };
  }

  /**
   * POST /v1/campaigns/{id}/pause (TM Checker, manual only, with a reason).
   * Legal from ACTIVE and BUDGET_EXHAUSTED; refused elsewhere.
   */
  async pause(tenantId: string, checkerId: string, campaignId: string, reason: string): Promise<{ status: 'PAUSED' }> {
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      await this.transition(trx, tenantId, campaignId, 'pause', ['PAUSED']);
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'PAUSE',
        subjectType: 'CAMPAIGN',
        subjectId: campaignId,
        detail: { reason },
      });
    });
    return { status: 'PAUSED' };
  }

  /**
   * POST /v1/campaigns/{id}/resume (TM Checker): the state follows the
   * budget - BUDGET_EXHAUSTED while the budget account has nothing left,
   * ACTIVE otherwise (section 7: budget exhausted is a state, not a pause).
   * No budget account yet means ACTIVE (nothing was funded).
   */
  async resume(tenantId: string, checkerId: string, campaignId: string): Promise<{ status: 'ACTIVE' | 'BUDGET_EXHAUSTED' }> {
    const status = await withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaign = await this.requireCampaign(trx, tenantId, campaignId);
      const targets = CAMPAIGN_TRANSITIONS[campaign.status]?.resume;
      if (!targets || targets.length === 0) {
        throw new InvalidTransitionError(campaign.status, 'resume');
      }
      let budgetLeft = 1;
      if (campaign.budget_account_id) {
        const balance = await trx.executeQuery(
          sql`select coalesce(balance, 0) as balance from account_balance
              where tenant_id = ${tenantId} and account_id = ${campaign.budget_account_id}`.compile(trx),
        );
        budgetLeft = Number((balance.rows[0] as { balance: string | number } | undefined)?.balance ?? 0);
      }
      const to: CampaignStatus = budgetLeft > 0 ? 'ACTIVE' : 'BUDGET_EXHAUSTED';
      await trx.executeQuery(sql`update campaign set status = ${to} where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx));
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'RESUME',
        subjectType: 'CAMPAIGN',
        subjectId: campaignId,
        detail: { resumed_to: to },
      });
      return to;
    });
    return { status };
  }

  /** GET /v1/campaigns/{id}/over-budget: the queue a checker decides on. */
  async getOverBudget(tenantId: string, campaignId: string, query: { cursor?: string; limit?: number }): Promise<{ items: Record<string, unknown>[]; total_points: number; next_cursor: string | null }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);
      const filters = [sql`tenant_id = ${tenantId}`, sql`campaign_id = ${campaignId}`];
      if (query.cursor) {
        filters.push(sql`order_position > ${Number(query.cursor)}`);
      }
      const rows = await trx.executeQuery(
        sql`select line_id, run_date, order_position, membership_id, points_due, points_paid, status, decline_reason
            from over_budget_line
            where ${sql.join(filters, sql` and `)}
            order by order_position limit ${limit + 1}`.compile(trx),
      );
      const page = rows.rows as Record<string, unknown>[];
      const totals = await trx.executeQuery(
        sql`select coalesce(sum(points_due), 0) as total from over_budget_line where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      const last = page[page.length - 1];
      return {
        items: page.slice(0, limit).map((row) => ({
          line_ref: row.line_id,
          membership: row.membership_id,
          points: Number(row.points_due),
          position: Number(row.order_position),
          points_paid: Number(row.points_paid ?? 0),
          status: row.status,
          decline_reason: row.decline_reason,
        })),
        total_points: Number((totals.rows[0] as { total: string }).total),
        next_cursor: page.length > limit && last ? String(last.order_position) : null,
      };
    });
  }

  /**
   * The approval hook staff.service's approve dispatch calls: lands the
   * approved version (approved_at set - the one UPDATE the immutability
   * trigger passes - live_version, status APPROVED) and writes the APPROVE
   * audit row. Runs on its own transaction, the same way
   * TenantSettingsService.applyApprovedChange does inside the approval
   * transition.
   */
  async applyApprovedChange(tenantId: string, checkerId: string, approvalId: string, detail: { campaign_id?: string; version?: number; new_cap?: number; kind?: string }): Promise<void> {
    if (detail.kind === 'BUDGET_CHANGE') {
      await this.requireBudget().applyBudgetRaise(tenantId, checkerId, approvalId, detail);
      return;
    }
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaignId = detail.campaign_id;
      const version = detail.version;
      if (!campaignId || !version) {
        throw Object.assign(new Error('the PROPOSE payload carries no campaign version'), apiError(422, 'RULE_INVALID'));
      }
      await applyTriggerOn(trx, tenantId, campaignId, 'approve');
      await trx.executeQuery(
        sql`update campaign_version set approved_at = now()
            where tenant_id = ${tenantId} and campaign_id = ${campaignId} and version = ${version}`.compile(trx),
      );
      await trx.executeQuery(
        sql`update campaign set live_version = ${version} where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      // The budget funds at approval (section 4: the budget starts at the
      // cap, funded by a BUDGET_FUND from the issuer): the campaign_budget
      // account is provisioned here - the forCampaign seam's first real
      // caller - the budget change is recorded at version 1, and the
      // BUDGET_FUND posts under the approval id.
      const budgetAccount = await trx.executeQuery(
        sql`select budget_account_id from campaign where tenant_id = ${tenantId} and campaign_id = ${campaignId} and budget_account_id is not null`.compile(trx),
      );
      if (budgetAccount.rows.length === 0) {
        await forCampaign(trx, tenantId, campaignId);
        const accountRow = await trx.executeQuery(
          sql`select account_id from ledger_account where tenant_id = ${tenantId} and account_type = 'campaign_budget' and owner_ref = ${campaignId}`.compile(trx),
        );
        const accountId = (accountRow.rows[0] as { account_id: string }).account_id;
        await trx.executeQuery(
          sql`update campaign set budget_account_id = ${accountId} where tenant_id = ${tenantId} and campaign_id = ${campaignId}`.compile(trx),
        );
        const cap = await trx.executeQuery(
          sql`select budget_cap from campaign_version where tenant_id = ${tenantId} and campaign_id = ${campaignId} and version = ${version}`.compile(trx),
        );
        const budgetCap = Number((cap.rows[0] as { budget_cap: string | number }).budget_cap);
        await trx.executeQuery(
          sql`insert into campaign_budget_change (tenant_id, campaign_id, budget_version, new_cap, approval_id)
              values (${tenantId}, ${campaignId}, 1, ${budgetCap}, ${approvalId})`.compile(trx),
        );
        await this.ledger.fundBudget(trx, { campaignId, points: budgetCap, requestId: approvalId, budgetVersion: 1 });
      }
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'APPROVE',
        subjectType: 'CAMPAIGN_VERSION',
        subjectId: campaignId,
        detail: { approval_id: approvalId, campaign_id: campaignId, version },
      });
    });
  }

  private requireBudget(): BudgetService {
    if (!this.budget) {
      throw new Error('BudgetService is not wired onto CampaignsService');
    }
    return this.budget;
  }

  /** The approval hook staff.service's reject dispatch calls. */
  async applyRejectedChange(tenantId: string, checkerId: string, approvalId: string, detail: { campaign_id?: string }, reason: string): Promise<void> {
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaignId = detail.campaign_id;
      if (!campaignId) {
        throw Object.assign(new Error('the PROPOSE payload carries no campaign'), apiError(422, 'RULE_INVALID'));
      }
      await this.transition(trx, tenantId, campaignId, 'reject');
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'REJECT',
        subjectType: 'CAMPAIGN_VERSION',
        subjectId: campaignId,
        detail: { approval_id: approvalId, reason },
      });
    });
  }

  /**
   * The internal triggers the budget service (03-03) and the scheduler
   * (phase 5) drive, through the same state table: exhaust/reactivate on
   * budget movements, end on the end date plus grace, close after the
   * return age limit. Not exposed over HTTP in this plan.
   */
  async applyInternalTrigger(tenantId: string, campaignId: string, trigger: 'exhaust' | 'reactivate' | 'activate' | 'end' | 'close'): Promise<CampaignStatus> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const campaign = await this.transition(trx, tenantId, campaignId, trigger);
      return campaign.status;
    });
  }

  /** The same triggers, run on the CALLER's open transaction (the budget paths). */
  async applyInternalTriggerOn(trx: KyselyTx, tenantId: string, campaignId: string, trigger: 'exhaust' | 'reactivate' | 'activate' | 'end' | 'close'): Promise<CampaignStatus> {
    const campaign = await applyTriggerOn(trx, tenantId, campaignId, trigger);
    return campaign.status;
  }
}
