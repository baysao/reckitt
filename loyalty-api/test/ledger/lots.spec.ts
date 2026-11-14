import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { bootLedgerHarness, createIsolatedTenant, destroyHarness, IsolatedLedger, PROVIDER } from './harness';

/**
 * The lots suite (plan 02-03): REDEEM and EXPIRE consume oldest-first with
 * the lot_id tiebreak, a return consumes its own invoice's lots first,
 * held points do not expire, and a negative balance never expires. Runs on
 * a throwaway e2e-ledger-* tenant so the lot state is deterministic per
 * run (the seeded membership's open lots accumulate across runs).
 */
describe('ledger lots (compose database, isolated fixture)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;
  let fixture: IsolatedLedger;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
    fixture = await createIsolatedTenant(harness);
  }, 120000);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  async function carriedLot(points: number, expiresOn: string): Promise<void> {
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.openingBalance(trx, {
        membershipId: fixture.membershipId, batchId: uuidv7(), rowId: uuidv7(), points, expiresAt: expiresOn,
      });
    });
  }

  async function consumptionLotIds(txnId: string): Promise<string[]> {
    return withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id from point_lot_consumption where tenant_id = ${fixture.tenantId} and txn_id = ${txnId} order by points desc, lot_id`.compile(trx),
      );
      return rows.rows.map((row) => String((row as { lot_id: string }).lot_id));
    });
  }

  async function openLotIds(): Promise<{ lotId: string; remaining: number }[]> {
    return withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id, remaining from point_lot where tenant_id = ${fixture.tenantId} and membership_id = ${fixture.membershipId} and remaining > 0 order by expires_on, lot_id`.compile(trx),
      );
      return rows.rows.map((row) => ({ lotId: String((row as { lot_id: string }).lot_id), remaining: Number((row as { remaining: number }).remaining) }));
    });
  }

  it('REDEEM consumes oldest-first by expires_on then lot_id (the tiebreak included)', async () => {
    // Two lots with the SAME carried expiry: the first-opened lot has the
    // smaller uuidv7 (time-ordered), so it is the tiebreak winner.
    await carriedLot(100, '2098-06-30');
    await carriedLot(100, '2098-06-30');
    const lotsBefore = await openLotIds();
    const oldest = lotsBefore[0]!.lotId;

    const redemptionId = uuidv7();
    const redeemTxn = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.hold(trx, { membershipId: fixture.membershipId, redemptionId, points: 120 });
      return harness.service.redeem(trx, { membershipId: fixture.membershipId, redemptionId, points: 120, provider: PROVIDER });
    });
    const consumed = await consumptionLotIds(redeemTxn.txnId);
    expect(consumed).toHaveLength(2);
    const lotsAfter = await openLotIds();
    expect(lotsAfter.find((lot) => lot.lotId === oldest)).toBeUndefined();
  }, 120000);

  it('a return consumes its own invoice lots before the oldest', async () => {
    const lineA = uuidv7();
    const lineB = uuidv7();
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.earn(trx, {
        membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId: lineA, points: 80,
        explanation: {}, distributor: 'DLV', invoiceSeries: 'LOTS', invoiceNo: 'A1', line: '1',
      });
      await harness.service.earn(trx, {
        membershipId: fixture.membershipId, campaignId: harness.campaignId, lineId: lineB, points: 80,
        explanation: {}, distributor: 'DLV', invoiceSeries: 'LOTS', invoiceNo: 'B1', line: '1',
      });
    });
    const returnTxn = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) =>
      harness.service.returnDeduction(trx, {
        membershipId: fixture.membershipId, campaignId: harness.campaignId, returnLineId: uuidv7(), originalLineId: lineA, points: 80,
        distributor: 'DLV', returnSeries: 'LOTSR', returnNo: 'A1', line: '1',
      }));
    const ownLots = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id from point_lot where tenant_id = ${fixture.tenantId} and source_line_id = ${lineA}`.compile(trx),
      );
      return rows.rows.map((row) => String((row as { lot_id: string }).lot_id));
    });
    const consumed = await consumptionLotIds(returnTxn.txnId);
    expect(consumed[0]).toBe(ownLots[0]);
  }, 120000);

  it('held points do not expire; a hold released after expiry expires in the next monthly run', async () => {
    await carriedLot(40, '2097-01-31');
    const redemptionId = uuidv7();
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.hold(trx, { membershipId: fixture.membershipId, redemptionId, points: 40 });
    });
    // The run may consume other past-expiry candidates (the earn lots from
    // the earlier tests in this file), but the held points themselves must
    // survive every run while the hold is ACTIVE.
    await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.expire(trx, { membershipId: fixture.membershipId, runMonth: '2097-02' }));
    const heldLotRemaining = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select remaining from point_lot where tenant_id = ${fixture.tenantId} and membership_id = ${fixture.membershipId} and expires_on = '2097-01-31'::date`.compile(trx),
      );
      return Number((rows.rows[0] as { remaining: number }).remaining);
    });
    expect(heldLotRemaining).toBe(40);
    await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.releaseHold(trx, { redemptionId }));
    const afterRelease = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.expire(trx, { membershipId: fixture.membershipId, runMonth: '2097-03' }));
    expect(afterRelease?.txnType).toBe('EXPIRE');
    const consumedAfterRelease = await consumptionLotIds(afterRelease!.txnId);
    const heldLotId = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id from point_lot where tenant_id = ${fixture.tenantId} and membership_id = ${fixture.membershipId} and expires_on = '2097-01-31'::date`.compile(trx),
      );
      return String((rows.rows[0] as { lot_id: string }).lot_id);
    });
    expect(consumedAfterRelease).toContain(heldLotId);
  }, 120000);

  it('a negative balance has no open lot and never expires', async () => {
    const { db, service } = harness;
    await withTenantTransaction(db, fixture.tenantId, async (trx) => {
      await service.returnDeduction(trx, {
        membershipId: fixture.membershipId, campaignId: harness.campaignId, returnLineId: uuidv7(), originalLineId: uuidv7(), points: 100000,
        distributor: 'DLV', returnSeries: 'LOTSNEG', returnNo: 'N1', line: '1',
      });
    });
    const balance = await withTenantTransaction(db, fixture.tenantId, (trx) => service.getMembershipBalance(trx, fixture.tenantId, fixture.membershipId));
    expect(balance.balance).toBeLessThan(0);
    const expired = await withTenantTransaction(db, fixture.tenantId, (trx) =>
      service.expire(trx, { membershipId: fixture.membershipId, runMonth: '2097-04' }));
    expect(expired).toBeNull();
  }, 120000);
});
