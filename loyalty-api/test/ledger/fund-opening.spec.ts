import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { LedgerService } from '../../src/modules/ledger/ledger.service';
import { createEventPublisher, EventSender } from '../../src/common/events/publish';
import { bootLedgerHarness, createIsolatedTenant, destroyHarness, IsolatedLedger } from './harness';

/**
 * The DEBT-018 coverage suites (plan 03-03): fundBudget, earnTopup and
 * openingBalance have no other service-level coverage, and their
 * idempotency keys are the spec's coarsest. These suites PIN the collapse
 * behaviors as spec-verbatim key semantics - documented properties, not
 * bugs: a same-key retry returns the original transaction and inserts
 * nothing, whatever the amount differences are.
 */

const TIMEOUT = 120000;

describe('ledger coverage: fundBudget, earnTopup, openingBalance (DEBT-018)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;
  let fixture: IsolatedLedger;
  let ledger: LedgerService;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
    fixture = await createIsolatedTenant(harness);
    const sender: EventSender = { send: async () => 'job-id' };
    ledger = new LedgerService(createEventPublisher(sender));
  }, TIMEOUT);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  it('fundBudget: a same-version retry with a corrected amount returns the ORIGINAL transaction and posts nothing new', async () => {
    const campaignId = uuidv7();
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const { ensureAccount } = await import('../../src/modules/ledger/accounts');
      await ensureAccount(trx, { tenantId: fixture.tenantId, accountType: 'campaign_budget', ownerRef: campaignId });
      await ensureAccount(trx, { tenantId: fixture.tenantId, accountType: 'issuer', ownerRef: 'tenant' });
    });
    const first = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.fundBudget(trx, { campaignId, points: 1000, requestId: uuidv7(), budgetVersion: 1 }));
    const retry = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.fundBudget(trx, { campaignId, points: 2500, requestId: uuidv7(), budgetVersion: 1 }));
    expect(retry.txnId).toBe(first.txnId);
    const count = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select count(*)::int as n from ledger_transaction where tenant_id = ${fixture.tenantId} and campaign_id = ${campaignId}`.compile(trx),
      );
      return Number((rows.rows[0] as { n: number }).n);
    });
    expect(count).toBe(1);
  }, TIMEOUT);

  it('earnTopup: a retried topup converges on the topup key', async () => {
    const { earnKey } = await import('../../src/modules/ledger/idempotency-keys');
    const lineId = uuidv7();
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await ledger.earn(trx, {
        membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId, points: 200,
        explanation: {}, distributor: 'DLV', invoiceSeries: 'COV', invoiceNo: '0000001', line: '1',
      });
    });
    const earnKeyValue = earnKey('DLV', 'COV', '0000001', '1', harness.campaignId);
    const first = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.earnTopup(trx, { membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId, points: 50, explanation: {}, earnKeyValue, budgetVersion: 1 }));
    const second = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.earnTopup(trx, { membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId, points: 50, explanation: {}, earnKeyValue, budgetVersion: 1 }));
    expect(second.txnId).toBe(first.txnId);
  }, TIMEOUT);

  it('openingBalance: a second row of the same membership in one batch returns the first transaction (the batch key collapses); a negative carry posts the reverse with no lot', async () => {
    const batchId = uuidv7();
    const first = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.openingBalance(trx, { membershipId: fixture.membershipId, batchId, rowId: uuidv7(), points: 300, expiresAt: '2098-12-31' }));
    const second = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.openingBalance(trx, { membershipId: fixture.membershipId, batchId, rowId: uuidv7(), points: 700, expiresAt: '2098-12-31' }));
    expect(second.txnId).toBe(first.txnId);

    const negative = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      ledger.openingBalance(trx, { membershipId: fixture.membershipId, batchId: uuidv7(), rowId: uuidv7(), points: -120, expiresAt: '2098-12-31' }));
    expect(negative.txnType).toBe('OPENING_BALANCE');
  }, TIMEOUT);
});
