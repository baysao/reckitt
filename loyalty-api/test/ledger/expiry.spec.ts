import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { bootLedgerHarness, createIsolatedTenant, destroyHarness, IsolatedLedger, PROVIDER } from './harness';

/**
 * The expiry suite (plan 02-03): the section 6 worked examples as
 * fixtures, with the lot dates carried in through OPENING_BALANCE (the
 * service path that keeps a carried expiry date). Runs on a throwaway
 * e2e-ledger-* tenant so each run starts from empty lot state.
 *
 * Section 6, expiry order: 500 points earned 10/01/2026 (lot to 31/01/2027)
 * and 300 earned 05/03/2026 (lot to 31/03/2027). A redemption of 600 uses
 * the January lot first (500), then 100 from March. The remaining 200
 * March points expire on 31/03/2027.
 */
describe('ledger expiry (section 6 worked examples, isolated fixture)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;
  let fixture: IsolatedLedger;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
    fixture = await createIsolatedTenant(harness);
  }, 120000);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  async function consumedByLot(txnId: string): Promise<Map<string, number>> {
    return withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id, points from point_lot_consumption where tenant_id = ${fixture.tenantId} and txn_id = ${txnId}`.compile(trx),
      );
      const map = new Map<string, number>();
      for (const row of rows.rows as { lot_id: string; points: string | number }[]) {
        map.set(String(row.lot_id), Number(row.points));
      }
      return map;
    });
  }

  it('a redemption of 600 uses the January lot first, then 100 from March', async () => {
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.openingBalance(trx, { membershipId: fixture.membershipId, batchId: uuidv7(), rowId: uuidv7(), points: 500, expiresAt: '2027-01-31' });
      await harness.service.openingBalance(trx, { membershipId: fixture.membershipId, batchId: uuidv7(), rowId: uuidv7(), points: 300, expiresAt: '2027-03-31' });
    });
    const janLot = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id from point_lot where tenant_id = ${fixture.tenantId} and membership_id = ${fixture.membershipId} and expires_on = '2027-01-31'::date`.compile(trx),
      );
      return String((rows.rows[0] as { lot_id: string }).lot_id);
    });
    const marLot = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id from point_lot where tenant_id = ${fixture.tenantId} and membership_id = ${fixture.membershipId} and expires_on = '2027-03-31'::date`.compile(trx),
      );
      return String((rows.rows[0] as { lot_id: string }).lot_id);
    });

    const redemptionId = uuidv7();
    const redeemTxn = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.hold(trx, { membershipId: fixture.membershipId, redemptionId, points: 600 });
      return harness.service.redeem(trx, { membershipId: fixture.membershipId, redemptionId, points: 600, provider: PROVIDER });
    });
    const consumed = await consumedByLot(redeemTxn.txnId);
    expect(consumed.get(janLot)).toBe(500);
    expect(consumed.get(marLot)).toBe(100);
    expect(consumed.size).toBe(2);
  }, 120000);

  it('the remaining 200 March points expire in the April run', async () => {
    const marLot = await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select lot_id, remaining from point_lot where tenant_id = ${fixture.tenantId} and membership_id = ${fixture.membershipId} and expires_on = '2027-03-31'::date`.compile(trx),
      );
      const row = rows.rows[0] as { lot_id: string; remaining: number };
      expect(Number(row.remaining)).toBe(200);
      return String(row.lot_id);
    });

    const expireTxn = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.expire(trx, { membershipId: fixture.membershipId, runMonth: '2027-04' }));
    expect(expireTxn?.txnType).toBe('EXPIRE');
    const consumed = await consumedByLot(expireTxn!.txnId);
    expect(consumed.get(marLot)).toBe(200);
  }, 120000);

  it('an OPENING_BALANCE lot expires on its carried date, not 12 months out', async () => {
    await withTenantTransaction(harness.db, fixture.tenantId, async (trx) => {
      await harness.service.openingBalance(trx, { membershipId: fixture.membershipId, batchId: uuidv7(), rowId: uuidv7(), points: 25, expiresAt: '2027-01-15' });
    });
    // A run before the carried date writes nothing for that lot (the
    // earlier tests' Jan/Mar lots were already consumed or expired).
    const early = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.expire(trx, { membershipId: fixture.membershipId, runMonth: '2027-01' }));
    expect(early).toBeNull();
    // The run after the carried date expires exactly that lot.
    const late = await withTenantTransaction(harness.db, fixture.tenantId, (trx) =>
      harness.service.expire(trx, { membershipId: fixture.membershipId, runMonth: '2027-02' }));
    expect(late?.txnType).toBe('EXPIRE');
  }, 120000);
});
