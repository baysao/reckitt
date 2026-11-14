import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { earnKey, redeemKey } from '../../src/modules/ledger/idempotency-keys';
import { uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { bootLedgerHarness, createIsolatedTenant, destroyHarness, IsolatedLedger, PROVIDER, txnCountByKey } from './harness';

/**
 * The idempotency suite (plan 02-03): the four scenarios the spec's test
 * table names - a re-sent earn, a rule edit plus re-run (one transaction
 * per key), a worker crash mid-batch (zero rows persist, the retry
 * converges), and the same redemption retried. Runs on a throwaway
 * e2e-ledger-* tenant: a fixed key on the seeded fixture would converge
 * with the previous run's committed retry (the ledger is append-only).
 */
describe('ledger idempotency (compose database, isolated fixture)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;
  let fixture: IsolatedLedger;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
    fixture = await createIsolatedTenant(harness);
  }, 120000);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  it('a re-sent earn with the same key returns the original transaction and inserts nothing', async () => {
    const command = {
      membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId: uuidv7(), points: 120,
      explanation: { scenario: 'resent' },
      distributor: 'DLV', invoiceSeries: 'IDEM', invoiceNo: '0000001', line: '1',
    };
    const key = earnKey(command.distributor, command.invoiceSeries, command.invoiceNo, command.line, command.campaignId);
    const first = await withTenantTransaction(harness.db, fixture.tenantId, (trx) => harness.service.earn(trx, command));
    const second = await withTenantTransaction(harness.db, fixture.tenantId, (trx) => harness.service.earn(trx, command));
    expect(second.txnId).toBe(first.txnId);
    expect(await txnCountByKey(harness, key, fixture.tenantId)).toBe(1);
  }, 120000);

  it('a rule edit plus re-run earns the same line once per campaign under different keys', async () => {
    const secondCampaign = uuidv7();
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await ensureCampaign(secondCampaign);
    });
    const lineId = uuidv7();
    const base = {
      membershipId: fixture.membershipId, lineId, points: 60, explanation: { scenario: 'rule-edit' },
      distributor: 'DLV', invoiceSeries: 'RULE', invoiceNo: '0000002', line: '1',
    };
    const first = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.earn(trx, { ...base, campaignId: harness.campaignId }));
    const second = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.earn(trx, { ...base, campaignId: secondCampaign, ruleId: 'rule.v2', ruleVersion: 2 }));
    expect(first.txnId).not.toBe(second.txnId);
    expect(first.idempotencyKey).not.toBe(second.idempotencyKey);
    expect(await txnCountByKey(harness, first.idempotencyKey, fixture.tenantId)).toBe(1);
    expect(await txnCountByKey(harness, second.idempotencyKey, fixture.tenantId)).toBe(1);
  }, 120000);

  it('a worker crash mid-batch leaves zero ledger rows for that attempt and a retry converges', async () => {
    const command = {
      membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId: uuidv7(), points: 45,
      explanation: { scenario: 'crash' },
      distributor: 'DLV', invoiceSeries: `CRASH-${uuidv7().slice(0, 8)}`, invoiceNo: '0000003', line: '1',
    };
    const key = earnKey(command.distributor, command.invoiceSeries, command.invoiceNo, command.line, command.campaignId);
    await expect(
      withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
        await harness.service.earn(trx, command);
        throw new Error('worker crash after the postings insert');
      }),
    ).rejects.toThrow('worker crash');
    expect(await txnCountByKey(harness, key, fixture.tenantId)).toBe(0);

    const retry = await withTenantTransaction(harness.db, fixture.tenantId, (trx) => harness.service.earn(trx, command));
    expect(await txnCountByKey(harness, key, fixture.tenantId)).toBe(1);
    expect(retry.txnType).toBe('EARN');
  }, 120000);

  it('the same redemption retried returns the original REDEEM transaction', async () => {
    const { db, service } = harness;
    const redemptionId = uuidv7();
    await withTenantTransaction(db, fixture.tenantId, async (trx) => {
      await service.openingBalance(trx, { membershipId: fixture.membershipId, batchId: uuidv7(), rowId: uuidv7(), points: 500, expiresAt: '2099-12-31' });
    });
    const first = await withTenantTransaction(db, fixture.tenantId, async (trx) => {
      await service.hold(trx, { membershipId: fixture.membershipId, redemptionId, points: 100 });
      return service.redeem(trx, { membershipId: fixture.membershipId, redemptionId, points: 100, provider: PROVIDER });
    });
    // The retry re-enters redeem alone: the hold is CAPTURED by the first
    // pass, and the key check returns the original before any hold work.
    const second = await withTenantTransaction(db, fixture.tenantId, (trx) =>
      service.redeem(trx, { membershipId: fixture.membershipId, redemptionId, points: 100, provider: PROVIDER }));
    expect(second.txnId).toBe(first.txnId);
    expect(await txnCountByKey(harness, redeemKey(redemptionId), fixture.tenantId)).toBe(1);
  }, 120000);

  async function ensureCampaign(campaignId: string): Promise<void> {
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const { ensureAccount } = await import('../../src/modules/ledger/accounts');
      await ensureAccount(trx, { tenantId: fixture.tenantId, accountType: 'campaign_budget', ownerRef: campaignId });
    });
  }
});
