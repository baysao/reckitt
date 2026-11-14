import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { EventPublisher, createEventPublisher, EventSender } from '../../src/common/events/publish';
import { KyselyDatabase, uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { CampaignsService } from '../../src/modules/campaigns/campaigns.service';
import { BudgetService } from '../../src/modules/campaigns/budget.service';
import { LedgerService } from '../../src/modules/ledger/ledger.service';
import { bootLedgerHarness, createIsolatedTenant, destroyHarness, IsolatedLedger } from '../ledger/harness';

/**
 * The budget suite (plan 03-03, spec section 7): the initial BUDGET_FUND
 * at version approval, the sequential cap cut with over_budget_line
 * recording, the 80/100 threshold events, BUDGET_EXHAUSTED and the
 * raise payout as EARN_TOPUP in order_position order, and the decline.
 * Runs on a throwaway e2e-ledger-* tenant through the real services with
 * a recording publisher.
 */

const TIMEOUT = 120000;

function fakePublisher(): { publisher: EventPublisher; sender: EventSender; sends: { name: string; data: unknown }[] } {
  const sends: { name: string; data: unknown }[] = [];
  const sender: EventSender = { send: async (name, data) => (sends.push({ name, data }), 'job-id') };
  return { publisher: createEventPublisher(sender), sender, sends };
}

describe('budget enforcement (compose database, isolated fixture)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;
  let fixture: IsolatedLedger;
  let campaigns: CampaignsService;
  let budget: BudgetService;
  let sends: { name: string; data: unknown }[];
  let campaignId: string;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
    fixture = await createIsolatedTenant(harness);
    const boss = fakePublisher();
    sends = boss.sends;
    const ledger = new LedgerService(boss.publisher);
    campaigns = new CampaignsService(harness.db, ledger, boss.publisher);
    budget = new BudgetService(harness.db, ledger, boss.publisher);
    campaigns.setBudget(budget);

    const created = await campaigns.createCampaign(fixture.tenantId, fixture.makerId, {
      name: 'Budget spec campaign',
      period: { starts_on: '2026-01-01', ends_on: '2027-12-31' },
      scope: {},
      rules: [{ kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 }],
      stacking: false,
      budget: 500000,
    });
    campaignId = created.campaign_id;
    const submitted = await campaigns.submitVersion(fixture.tenantId, fixture.makerId, campaignId, undefined);
    await campaigns.applyApprovedChange(fixture.tenantId, uuidv7(), submitted.approval_id, {
      kind: 'CAMPAIGN_VERSION', campaign_id: campaignId, version: created.version,
    });
  }, TIMEOUT);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  it('approval funds the budget: issuer -cap, campaign_budget +cap, the change recorded at version 1', async () => {
    const state = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const campaign = await trx.executeQuery(
        sql`select budget_account_id from campaign where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      const accountId = (campaign.rows[0] as { budget_account_id: string }).budget_account_id;
      const balances = await trx.executeQuery(
        sql`select la.owner_ref, ab.balance from account_balance ab join ledger_account la on la.account_id = ab.account_id and la.tenant_id = ab.tenant_id
            where ab.tenant_id = ${fixture.tenantId} and (la.owner_ref = ${campaignId} or la.account_type = 'issuer')`.compile(trx),
      );
      const change = await trx.executeQuery(
        sql`select budget_version, new_cap from campaign_budget_change where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      return { accountId, balances: balances.rows, change: change.rows[0] };
    });
    expect(state.accountId).toBeTruthy();
    expect(Number((state.change as { budget_version: number; new_cap: string | number }).new_cap)).toBe(500000);
    expect(Number((state.change as { budget_version: number }).budget_version)).toBe(1);
    const budgetBalance = (state.balances as { owner_ref: string; balance: string | number }[]).find((b) => b.owner_ref === campaignId);
    expect(Number(budgetBalance?.balance ?? 0)).toBe(500000);
  }, TIMEOUT);

  it('a posting over the cap is CUT, the rest is recorded, the campaign exhausts, thresholds fire', async () => {
    await campaigns.applyInternalTrigger(fixture.tenantId, campaignId, 'activate');
    const outcome = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      budget.postCampaignEarn(trx, {
        tenantId: fixture.tenantId, campaignId, membershipId: fixture.membershipId,
        lineId: uuidv7(), points: 600000, orderPosition: 1, runDate: '2026-11-14',
        earn: { distributor: 'DLV', invoiceSeries: 'BUD', invoiceNo: '0000001', line: '1' },
      }));
    expect(outcome).toMatchObject({ postedPoints: 500000, cut: true });
    expect(outcome.overBudgetLineId).toBeTruthy();

    const campaign = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select status from campaign where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      const over = await trx.executeQuery(
        sql`select points_due, status from over_budget_line where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      return { status: (rows.rows[0] as { status: string }).status, over: over.rows[0] };
    });
    expect(campaign.status).toBe('BUDGET_EXHAUSTED');
    expect(Number((campaign.over as { points_due: string }).points_due)).toBe(100000);
    expect((campaign.over as { status: string }).status).toBe('WAITING');

    const percents = sends.filter((s) => s.name === 'BudgetThresholdReached').map((s) => (s.data as { percent: number }).percent);
    expect(percents).toContain(80);
    expect(percents).toContain(100);
  }, TIMEOUT);

  it('a raise pays the recorded line as EARN_TOPUP in order and the campaign returns to ACTIVE', async () => {
    const raise = await campaigns.submitBudgetRaise(fixture.tenantId, fixture.makerId, campaignId, 700000, 'quarter budget increase');
    await campaigns.applyApprovedChange(fixture.tenantId, uuidv7(), raise.approval_id, {
      kind: 'BUDGET_CHANGE', campaign_id: campaignId, new_cap: 700000,
    });

    const state = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const campaign = await trx.executeQuery(
        sql`select status from campaign where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      const over = await trx.executeQuery(
        sql`select points_due, points_paid, status from over_budget_line where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      const topups = await trx.executeQuery(
        sql`select count(*)::int as n from ledger_transaction where tenant_id = ${fixture.tenantId} and txn_type = 'EARN_TOPUP' and campaign_id = ${campaignId}`.compile(trx),
      );
      return {
        status: (campaign.rows[0] as { status: string }).status,
        over: over.rows[0] as { points_due: number; points_paid: number; status: string },
        topups: Number((topups.rows[0] as { n: number }).n),
      };
    });
    expect(state.status).toBe('ACTIVE');
    expect(Number(state.over.points_due)).toBe(100000);
    expect(Number(state.over.points_paid)).toBe(100000);
    expect(state.over.status).toBe('PAID');
    expect(state.topups).toBe(1);
  }, TIMEOUT);

  it('the decline marks the open lines with the shop-visible reason and pays nothing', async () => {
    // 150,000 against the 100,000 remaining: the cut records a WAITING line.
    await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      budget.postCampaignEarn(trx, {
        tenantId: fixture.tenantId, campaignId, membershipId: fixture.membershipId,
        lineId: uuidv7(), points: 150000, orderPosition: 2, runDate: '2026-11-14',
        earn: { distributor: 'DLV', invoiceSeries: 'BUD', invoiceNo: '0000002', line: '1' },
      }));
    const declined = await budget.declineOverBudget(fixture.tenantId, uuidv7(), campaignId, 'not this quarter');
    expect(declined.declined).toBeGreaterThanOrEqual(1);
    const rows = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const result = await trx.executeQuery(
        sql`select status, decline_reason from over_budget_line where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId} and status = 'DECLINED'`.compile(trx),
      );
      return result.rows as { status: string; decline_reason: string }[];
    });
    expect(rows.every((row) => row.decline_reason === 'not this quarter')).toBe(true);
  }, TIMEOUT);
});
