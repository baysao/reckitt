import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Kysely, PostgresDialect, sql } from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';
import { LedgerService, BalanceInsufficientError, LedgerDuplicatePostError, Txn } from '../../src/modules/ledger/ledger.service';
import { createEventPublisher, EventSender } from '../../src/common/events/publish';
import { KyselyDatabase, uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { ensureAccount, forMembership, forProvider, forTenant } from '../../src/modules/ledger/accounts';

/**
 * DB-backed smoke for the ledger service against the compose stack (plan
 * 02-02 verification): earn twice returns the same transaction, the
 * hold/redeem/release lifecycle, refund, expire with held protection, and
 * the duplicate-key concurrency path. Runs on a throwaway e2e-ledger-*
 * tenant; plan 02-03's hygiene teardown removes e2e-% tenants after a
 * run. Postings and transactions are append-only, so their rows stay
 * behind as orphans of the deleted tenant - inert, RLS-invisible, and
 * bounded per run.
 */

const TENANT_CODE = `e2e-ledger-${Date.now()}`;

function fakeBoss(): { sender: EventSender; sends: { name: string; data: unknown }[] } {
  const sends: { name: string; data: unknown }[] = [];
  return { sender: { send: async (name, data) => (sends.push({ name, data }), 'job-id') }, sends };
}

describe('ledger service smoke', () => {
  let appDb: KyselyDatabase;
  let platformDb: KyselyDatabase;
  let service: LedgerService;
  let sends: { name: string; data: unknown }[];
  let tenantId: string;
  let identityId: string;
  let membershipId: string;
  let membership2Id: string;
  let campaignId: string;
  const provider = 'gotit';
  const invoice = { distributor: 'DLV', invoiceSeries: 'AA/2026', invoiceNo: '0001234' };

  beforeAll(async () => {
    platformDb = new Kysely<Record<string, never>>({
      dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.PLATFORM_DATABASE_URL }) }),
    });
    appDb = new Kysely<Record<string, never>>({
      dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) }),
    });
    const boss = fakeBoss();
    sends = boss.sends;
    service = new LedgerService(createEventPublisher(boss.sender));

    tenantId = uuidv7();
    await platformDb.executeQuery(
      sql`insert into tenant (tenant_id, code, display_name, status) values (${tenantId}, ${TENANT_CODE}, 'Ledger Smoke', 'ONBOARDING')`.compile(platformDb),
    );
    await withTenantTransaction(appDb, tenantId, async (trx) => {
      await forTenant(trx, tenantId);
      identityId = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_identity (shop_identity_id, phone_ciphertext, phone_hmac, key_version, verification_status, status)
            values (${identityId}, ${Buffer.from('smoke')}, ${Buffer.from(`smoke-${identityId}`)}, 1, 'OTP_VERIFIED', 'ACTIVE')`.compile(trx),
      );
      membershipId = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_membership (tenant_id, membership_id, shop_identity_id, shop_name, channel, outlet_type, current_tier, status, linked_via)
            values (${tenantId}, ${membershipId}, ${identityId}, 'Smoke Shop', 'UNSPECIFIED', 'UNSPECIFIED', 'THANH_VIEN', 'ACTIVE', 'SELF_REGISTER')`.compile(trx),
      );
      const identity2Id = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_identity (shop_identity_id, phone_ciphertext, phone_hmac, key_version, verification_status, status)
            values (${identity2Id}, ${Buffer.from('smoke2')}, ${Buffer.from(`smoke-${identity2Id}`)}, 1, 'OTP_VERIFIED', 'ACTIVE')`.compile(trx),
      );
      membership2Id = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_membership (tenant_id, membership_id, shop_identity_id, shop_name, channel, outlet_type, current_tier, status, linked_via)
            values (${tenantId}, ${membership2Id}, ${identity2Id}, 'Smoke Shop Two', 'UNSPECIFIED', 'UNSPECIFIED', 'THANH_VIEN', 'ACTIVE', 'SELF_REGISTER')`.compile(trx),
      );
      await forMembership(trx, tenantId, membershipId);
      await forMembership(trx, tenantId, membership2Id);
      await forProvider(trx, tenantId, provider);
      campaignId = uuidv7();
      await ensureAccount(trx, { tenantId, accountType: 'campaign_budget', ownerRef: campaignId });
    });
  });

  afterAll(async () => {
    // Append-only ledger rows stay behind (the triggers reject even
    // superuser deletes); the tenant and its mutable rows go.
    await withTenantTransaction(appDb, tenantId, async (trx) => {
      await trx.executeQuery(sql`delete from shop_membership where tenant_id = ${tenantId}`.compile(trx));
      await trx.executeQuery(sql`delete from shop_identity where shop_identity_id = ${identityId}`.compile(trx));
    }).catch(() => undefined);
    await platformDb.executeQuery(sql`delete from tenant where tenant_id = ${tenantId}`.compile(platformDb)).catch(() => undefined);
    await appDb.destroy().catch(() => undefined);
    await platformDb.destroy().catch(() => undefined);
  });

  it('earn posts balanced, opens a lot, projects and emits - and a repeat returns the same txn', async () => {
    const command = { membershipId, campaignId, lineId: uuidv7(), points: 100, explanation: { rule: 'smoke' }, ...invoice, line: '3' };
    const txn = await withTenantTransaction(appDb, tenantId, (trx) => service.earn(trx, command));
    expect(txn.txnType).toBe('EARN');

    const posted = await withTenantTransaction(appDb, tenantId, async (trx) => {
      const postings = await trx.executeQuery(
        sql`select account_id, points from ledger_posting where tenant_id = ${tenantId} and txn_id = ${txn.txnId} order by points`.compile(trx),
      );
      const lots = await trx.executeQuery(
        sql`select remaining, expires_on from point_lot where tenant_id = ${tenantId} and membership_id = ${membershipId}`.compile(trx),
      );
      const balances = await trx.executeQuery(
        sql`select la.account_type as account_type, ab.balance as balance from account_balance ab join ledger_account la on la.account_id = ab.account_id and la.tenant_id = ab.tenant_id
            where ab.tenant_id = ${tenantId} and la.owner_ref in (${campaignId}, ${membershipId}) order by la.account_type`.compile(trx),
      );
      return { postings: postings.rows, lots: lots.rows, balances: balances.rows };
    });

    expect(posted.postings).toHaveLength(2);
    expect(posted.postings.reduce((sum: number, p) => sum + Number((p as { points: number }).points), 0)).toBe(0);
    expect(Number((posted.lots[0] as { remaining: number }).remaining)).toBe(100);
    const earned = (posted.lots[0] as { expires_on: Date | string }).expires_on;
    expect((earned instanceof Date ? earned.toISOString() : String(earned)).slice(0, 10)).toMatch(/^20\d\d-\d\d-\d\d$/);
    expect(posted.balances.map((b) => Number((b as { balance: number }).balance))).toEqual([-100, 100]);
    expect(posted.balances.map((b) => (b as { account_type: string }).account_type)).toEqual(['campaign_budget', 'shop_points']);
    expect(sends.filter((s) => s.name === 'LedgerPosted')).toHaveLength(1);

    const repeat = await withTenantTransaction(appDb, tenantId, (trx) => service.earn(trx, command));
    expect(repeat.txnId).toBe(txn.txnId);
    expect(sends.filter((s) => s.name === 'LedgerPosted')).toHaveLength(1);
  });

  it('hold, redeem and release follow the lifecycle', async () => {
    await withTenantTransaction(appDb, tenantId, (trx) => service.hold(trx, { membershipId, redemptionId: '11111111-1111-4111-8111-000000000001', points: 40 }));
    const afterHold = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(afterHold.available).toBe(60);

    const redeemTxn = await withTenantTransaction(appDb, tenantId, (trx) =>
      service.redeem(trx, { membershipId, redemptionId: '11111111-1111-4111-8111-000000000001', points: 40, provider }));
    expect(redeemTxn.txnType).toBe('REDEEM');

    const afterRedeem = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(afterRedeem).toEqual({ balance: 60, held: 0, available: 60 });

    const holdState = await withTenantTransaction(appDb, tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select status, points from point_hold where tenant_id = ${tenantId} and redemption_id = '11111111-1111-4111-8111-000000000001'`.compile(trx),
      );
      return rows.rows[0] as { status: string; points: number };
    });
    expect(holdState.status).toBe('CAPTURED');

    await withTenantTransaction(appDb, tenantId, (trx) => service.hold(trx, { membershipId, redemptionId: '11111111-1111-4111-8111-000000000002', points: 30 }));
    await withTenantTransaction(appDb, tenantId, (trx) => service.releaseHold(trx, { redemptionId: '11111111-1111-4111-8111-000000000002' }));
    const afterRelease = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(afterRelease).toEqual({ balance: 60, held: 0, available: 60 });
    expect(afterRedeem.balance).toBe(60);
  });

  it('refund reverses a posted redeem: balance back, redeemed drained, lot opened, hold stays CAPTURED', async () => {
    const redemptionId = '11111111-1111-4111-8111-000000000003';
    await withTenantTransaction(appDb, tenantId, (trx) => service.hold(trx, { membershipId, redemptionId, points: 25 }));
    await withTenantTransaction(appDb, tenantId, (trx) =>
      service.redeem(trx, { membershipId, redemptionId, points: 25, provider }));
    const refundTxn = await withTenantTransaction(appDb, tenantId, (trx) =>
      service.refund(trx, { membershipId, redemptionId }));
    expect(refundTxn.txnType).toBe('REFUND');
    const after = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(after).toEqual({ balance: 60, held: 0, available: 60 });
    const holdState = await withTenantTransaction(appDb, tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select status from point_hold where tenant_id = ${tenantId} and redemption_id = ${redemptionId}`.compile(trx),
      );
      return (rows.rows[0] as { status: string }).status;
    });
    expect(holdState).toBe('CAPTURED');
  });

  it('expire consumes past lots oldest-first and never the held points', async () => {
    const nextMonth = (offset: number): string => {
      const now = new Date();
      const shifted = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
      return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const runMonth = nextMonth(1);

    // No lot is past expiry yet: the run writes nothing.
    const empty = await withTenantTransaction(appDb, tenantId, (trx) => service.expire(trx, { membershipId, runMonth }));
    expect(empty).toBeNull();

    // One backdated lot: 30 points expiring yesterday (the fixture lot's
    // points have no backing posting, so keep it below the 60 balance).
    await withTenantTransaction(appDb, tenantId, async (trx) => {
      const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
      await trx.executeQuery(
        sql`insert into point_lot (tenant_id, lot_id, membership_id, source_txn_id, campaign_id, source_line_id, points, remaining, expires_on)
            values (${tenantId}, ${uuidv7()}, ${membershipId}, ${uuidv7()}, null, null, 30, 30, ${yesterday}::date)`.compile(trx),
      );
    });

    const txn = await withTenantTransaction(appDb, tenantId, (trx) => service.expire(trx, { membershipId, runMonth }));
    expect(txn).not.toBeNull();
    expect(txn?.txnType).toBe('EXPIRE');
    const after = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(after.balance).toBe(30);

    // Held points survive the run: 10 held of 10 candidates -> nothing expires.
    await withTenantTransaction(appDb, tenantId, (trx) => service.hold(trx, { membershipId, redemptionId: '11111111-1111-4111-8111-000000000004', points: 10 }));
    const backdated = new Date(Date.now() - 48 * 3600 * 1000).toISOString().slice(0, 10);
    await withTenantTransaction(appDb, tenantId, async (trx) => {
      await trx.executeQuery(
        sql`insert into point_lot (tenant_id, lot_id, membership_id, source_txn_id, campaign_id, source_line_id, points, remaining, expires_on)
            values (${tenantId}, ${uuidv7()}, ${membershipId}, ${uuidv7()}, null, null, 10, 10, ${backdated}::date)`.compile(trx),
      );
    });
    const held = await withTenantTransaction(appDb, tenantId, (trx) => service.expire(trx, { membershipId, runMonth: nextMonth(2) }));
    expect(held).toBeNull();
    await withTenantTransaction(appDb, tenantId, (trx) => service.releaseHold(trx, { redemptionId: '11111111-1111-4111-8111-000000000004' }));
    const afterRelease = await withTenantTransaction(appDb, tenantId, (trx) => service.expire(trx, { membershipId, runMonth: nextMonth(3) }));
    expect(afterRelease?.txnType).toBe('EXPIRE');
    const final = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(final.balance).toBe(20);
  });

  it('a return deduction larger than all lots takes the balance negative and blocks redeem', async () => {
    const returnTxn = await withTenantTransaction(appDb, tenantId, (trx) =>
      service.returnDeduction(trx, {
        membershipId: membership2Id, campaignId, returnLineId: uuidv7(), originalLineId: uuidv7(), points: 50,
        distributor: 'DLV', returnSeries: 'RR/2026', returnNo: '0007777', line: '3',
      }));
    expect(returnTxn.txnType).toBe('RETURN_DEDUCTION');
    const after = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membership2Id));
    expect(after.balance).toBe(-50);
    // While the balance is below zero the redemption is blocked at the
    // hold, the flow's entry point (spec section 4 / section 9 HELD).
    await expect(
      withTenantTransaction(appDb, tenantId, (trx) => service.hold(trx, { membershipId: membership2Id, redemptionId: '11111111-1111-4111-8111-000000000005', points: 1 })),
    ).rejects.toThrow(BalanceInsufficientError);
  });

  it('adjust(+N) opens a lot, adjust(-N) consumes oldest-first, both stay balanced', async () => {
    const requestId = uuidv7();
    const up = await withTenantTransaction(appDb, tenantId, (trx) =>
      service.adjust(trx, { membershipId: membership2Id, requestId, points: 30, reason: 'smoke goodwill' }));
    expect(up.txnType).toBe('ADJUSTMENT');
    const afterUp = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membership2Id));
    expect(afterUp.balance).toBe(-20);

    const down = await withTenantTransaction(appDb, tenantId, (trx) =>
      service.adjust(trx, { membershipId: membership2Id, requestId: uuidv7(), points: -5, reason: 'smoke correction' }));
    expect(down.txnType).toBe('ADJUSTMENT');
    const afterDown = await withTenantTransaction(appDb, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membership2Id));
    expect(afterDown.balance).toBe(-25);

    const lotState = await withTenantTransaction(appDb, tenantId, async (trx) => {
      const lot = await trx.executeQuery(
        sql`select remaining from point_lot where tenant_id = ${tenantId} and membership_id = ${membership2Id} and source_txn_id = ${up.txnId}`.compile(trx),
      );
      const consumption = await trx.executeQuery(
        sql`select count(*)::int as n from point_lot_consumption c join point_lot l on l.lot_id = c.lot_id and l.tenant_id = c.tenant_id
            where c.tenant_id = ${tenantId} and l.membership_id = ${membership2Id} and c.txn_id = ${down.txnId}`.compile(trx),
      );
      return { lot: lot.rows[0] as { remaining: number } | undefined, consumption: Number((consumption.rows[0] as { n: number }).n) };
    });
    expect(Number(lotState.lot?.remaining)).toBe(25);
    expect(lotState.consumption).toBe(1);
  });

  it('concurrent same-key earns converge to one transaction via the duplicate-key path', async () => {
    const command = { membershipId, campaignId, lineId: uuidv7(), points: 7, explanation: { rule: 'race' }, ...invoice, line: '9' };
    const attempts = [
      withTenantTransaction(appDb, tenantId, (trx) => service.earn(trx, command)).catch((error) => error),
      withTenantTransaction(appDb, tenantId, (trx) => service.earn(trx, command)).catch((error) => error),
    ];
    const [first, second] = await Promise.all(attempts);
    const outcomes: (Txn | Error)[] = [first, second];
    const txns = outcomes.filter((outcome): outcome is Txn => !(outcome instanceof Error));
    const errors = outcomes.filter((outcome): outcome is Error => outcome instanceof Error);

    // Either the loser hit the UNIQUE constraint (aborted, the caller
    // retries) or its key check ran after the winner committed and
    // returned the same transaction - both are the duplicate-key path
    // converging on exactly one transaction.
    for (const error of errors) {
      expect(error).toBeInstanceOf(LedgerDuplicatePostError);
    }
    expect(txns.length).toBeGreaterThanOrEqual(1);
    expect(new Set(txns.map((txn) => txn.txnId)).size).toBe(1);

    const retry = await withTenantTransaction(appDb, tenantId, (trx) => service.earn(trx, command));
    expect(retry.txnId).toBe(txns[0]!.txnId);

    const count = await withTenantTransaction(appDb, tenantId, async (trx) => {
      const rows = await trx.executeQuery(
        sql`select count(*)::int as n from ledger_transaction where tenant_id = ${tenantId} and membership_id = ${membershipId} and explanation->>'rule' = 'race'`.compile(trx),
      );
      return Number((rows.rows[0] as { n: number }).n);
    });
    expect(count).toBe(1);
  });
});
