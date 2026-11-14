import { Kysely, PostgresDialect, sql } from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';
import { ColumnCryptoKeys, hmacBlindIndex, loadColumnCryptoKeys, normalisePhone } from '../../src/common/crypto/column-crypto';
import { createEventPublisher, EventSender } from '../../src/common/events/publish';
import { KyselyDatabase, uuidv7, withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { LedgerService } from '../../src/modules/ledger/ledger.service';
import { ensureAccount, forMembership, forTenant } from '../../src/modules/ledger/accounts';
import { DEMO_CAMPAIGN_ID, DEMO_PHONE, TENANT_A } from '../../scripts/seed';
import type PgBoss from 'pg-boss';

/**
 * The ledger test harness (plan 02-03): the real LedgerService against the
 * compose database, on the seeded tenant A fixtures, with a recording
 * publisher (pg-boss sends are bound to the caller's transaction in
 * production; the suites only need to count them). LEDGER_RUNS caps the
 * fast-check runs - 100 locally, 10000 on the nightly.
 */

export const PROVIDER = 'gotit';

export function ledgerRuns(): number {
  const parsed = Number(process.env.LEDGER_RUNS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 100;
}

function recordingBoss(): { sender: EventSender; sends: { name: string; data: unknown }[] } {
  const sends: { name: string; data: unknown }[] = [];
  return { sender: { send: async (name: string, data: object, _options: PgBoss.SendOptions) => (sends.push({ name, data }), 'job-id') }, sends };
}

export interface LedgerHarness {
  readonly db: KyselyDatabase;
  readonly platformDb: KyselyDatabase;
  readonly service: LedgerService;
  readonly sends: { name: string; data: unknown }[];
  readonly tenantId: string;
  readonly membershipId: string;
  readonly campaignId: string;
}

/** Resolves the seeded tenant A and its demo membership; the seed (globalSetup) has provisioned their accounts. */
export async function bootLedgerHarness(): Promise<LedgerHarness> {
  const env = process.env as Record<string, string | undefined>;
  const db = new Kysely<Record<string, never>>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString: env.DATABASE_URL }) }),
    log: (event) => {
      if (event.level === 'error') {
        console.log('KYSELY-ERROR', event.error instanceof Error ? event.error.message : event.error, '|', event.query.sql.slice(0, 300));
      }
    },
  });
  const platformDb = new Kysely<Record<string, never>>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString: env.PLATFORM_DATABASE_URL }) }),
  });
  const boss = recordingBoss();
  const service = new LedgerService(createEventPublisher(boss.sender));

  const keys: ColumnCryptoKeys = loadColumnCryptoKeys(env);
  const phoneHmac = hmacBlindIndex(normalisePhone(DEMO_PHONE), keys.hmacKey, keys.keyVersion);

  const tenantRow = await platformDb.executeQuery(
    sql`select tenant_id from tenant where code = ${TENANT_A.code}`.compile(platformDb),
  );
  const tenantId = (tenantRow.rows[0] as { tenant_id: string }).tenant_id;
  const membership = await withTenantTransaction(db, tenantId, async (trx) => {
    const row = await trx.executeQuery(
      sql`select m.membership_id from shop_membership m
          join shop_identity i on i.shop_identity_id = m.shop_identity_id
          where m.tenant_id = ${tenantId} and i.phone_hmac = ${phoneHmac}`.compile(trx),
    );
    return (row.rows[0] as { membership_id: string }).membership_id;
  });
  return { db, platformDb, service, sends: boss.sends, tenantId, membershipId: membership, campaignId: DEMO_CAMPAIGN_ID };
}

export async function destroyHarness(harness: LedgerHarness): Promise<void> {
  await harness.db.destroy().catch(() => undefined);
  await harness.platformDb.destroy().catch(() => undefined);
}

/** Provisions a fresh campaign_budget account inside the open transaction (the event that needs it). */
export async function ensureCampaignAccount(harness: LedgerHarness, campaignId: string): Promise<void> {
  await withTenantTransaction(harness.db, harness.tenantId, async (trx) => {
    await ensureAccount(trx, { tenantId: harness.tenantId, accountType: 'campaign_budget', ownerRef: campaignId });
  });
}

export interface IsolatedLedger {
  readonly tenantId: string;
  readonly membershipId: string;
  readonly identityId: string;
  readonly makerId: string;
  readonly checkerId: string;
}

/**
 * A throwaway e2e-ledger-* tenant with one provisioned membership: the
 * fixtures that need deterministic lot state (the lots and expiry suites)
 * run here instead of on the seeded membership, whose open lots
 * accumulate across runs. The global-setup teardown deletes e2e-% tenants
 * after the run; the ledger rows stay behind as documented orphans.
 */
export async function createIsolatedTenant(harness: LedgerHarness): Promise<IsolatedLedger> {
  const tenantId = uuidv7();
  const code = `e2e-ledger-${tenantId.slice(0, 13)}`;
  await harness.platformDb.executeQuery(
    sql`insert into tenant (tenant_id, code, display_name, status) values (${tenantId}, ${code}, 'Ledger Fixture', 'ONBOARDING')`.compile(harness.platformDb),
  );
  const identityId = uuidv7();
  const membershipId = uuidv7();
  const makerId = uuidv7();
  const checkerId = uuidv7();
  await withTenantTransaction(harness.db, tenantId, async (trx) => {
    await forTenant(trx, tenantId);
    await trx.executeQuery(
      sql`insert into shop_identity (shop_identity_id, phone_ciphertext, phone_hmac, key_version, verification_status, status)
          values (${identityId}, ${Buffer.from('fixture')}, ${Buffer.from(`fixture-${identityId}`)}, 1, 'OTP_VERIFIED', 'ACTIVE')`.compile(trx),
    );
    await trx.executeQuery(
      sql`insert into shop_membership (tenant_id, membership_id, shop_identity_id, shop_name, channel, outlet_type, current_tier, status, linked_via)
          values (${tenantId}, ${membershipId}, ${identityId}, 'Fixture Shop', 'UNSPECIFIED', 'UNSPECIFIED', 'THANH_VIEN', 'ACTIVE', 'SELF_REGISTER')`.compile(trx),
    );
    await forMembership(trx, tenantId, membershipId);
    await ensureAccount(trx, { tenantId, accountType: 'campaign_budget', ownerRef: DEMO_CAMPAIGN_ID });
    await ensureAccount(trx, { tenantId, accountType: 'redeemed', ownerRef: PROVIDER });
    // Campaign staff: the approval rows carry maker/checker foreign keys,
    // so the fixture carries two real staff users with the campaign roles.
    await trx.executeQuery(
      sql`insert into staff_user (staff_user_id, email, display_name, status) values (${makerId}, ${`maker-${tenantId}@ledger-fixture.test`}, 'Fixture Maker', 'ACTIVE')`.compile(trx),
    );
    await trx.executeQuery(
      sql`insert into staff_user (staff_user_id, email, display_name, status) values (${checkerId}, ${`checker-${tenantId}@ledger-fixture.test`}, 'Fixture Checker', 'ACTIVE')`.compile(trx),
    );
    await trx.executeQuery(
      sql`insert into staff_role (tenant_id, staff_user_id, role) values (${tenantId}, ${makerId}, 'TM_MAKER'), (${tenantId}, ${checkerId}, 'TM_CHECKER')`.compile(trx),
    );

  });
  return { tenantId, membershipId, identityId, makerId, checkerId };
}

export interface RebuildRow {
  readonly accountType: string;
  readonly ownerRef: string;
  readonly stored: number;
  readonly rebuilt: number;
  readonly heldStored: number;
  readonly heldFromHolds: number;
}

export interface LedgerInvariants {
  /** Per account: the projection equals the rebuild from postings, and held equals the ACTIVE holds. */
  readonly mismatches: string[];
  /** Per transaction: the postings sum to zero. */
  readonly zeroSumViolations: string[];
}

/**
 * Rebuilds every ledger account of the tenant from its postings and
 * compares with the stored projection; held is rebuilt from the ACTIVE
 * holds. Also lists any transaction whose postings do not sum to zero.
 * The invariant "held points are never spendable" is exactly
 * heldStored == heldFromHolds together with balance == rebuilt: available
 * is derived as balance - held, so a projection that equals its rebuild
 * can never offer more than the lots allow.
 */
export async function checkInvariants(harness: LedgerHarness, tenantId = harness.tenantId): Promise<LedgerInvariants> {
  const { db } = harness;
  return withTenantTransaction(db, tenantId, async (trx) => {
    const accounts = await trx.executeQuery(
      sql`select account_id, account_type, owner_ref from ledger_account where tenant_id = ${tenantId}`.compile(trx),
    );
    const mismatches: string[] = [];
    for (const account of accounts.rows as { account_id: string; account_type: string; owner_ref: string }[]) {
      const rebuiltRow = await trx.executeQuery(
        sql`select coalesce(sum(points), 0) as rebuilt from ledger_posting where tenant_id = ${tenantId} and account_id = ${account.account_id}`.compile(trx),
      );
      const projectionRow = await trx.executeQuery(
        sql`select balance, held from account_balance where tenant_id = ${tenantId} and account_id = ${account.account_id}`.compile(trx),
      );
      const rebuilt = Number((rebuiltRow.rows[0] as { rebuilt: string }).rebuilt);
      const projection = projectionRow.rows[0] as { balance: string; held: string } | undefined;
      const stored = Number(projection?.balance ?? 0);
      const heldStored = Number(projection?.held ?? 0);
      let heldFromHolds = 0;
      if (account.account_type === 'shop_points') {
        const holdsRow = await trx.executeQuery(
          sql`select coalesce(sum(points), 0) as held from point_hold
              where tenant_id = ${tenantId} and membership_id = ${account.owner_ref} and status = 'ACTIVE'`.compile(trx),
        );
        heldFromHolds = Number((holdsRow.rows[0] as { held: string }).held);
        // The held-points-still-exist identity: ACTIVE holds pin points
        // that must still sit in open lots. An expire run that consumed
        // held points (the unlocked-read race class) drops sum(remaining)
        // below the hold total while every other invariant stays green.
        const remainingRow = await trx.executeQuery(
          sql`select coalesce(sum(remaining), 0) as total from point_lot
              where tenant_id = ${tenantId} and membership_id = ${account.owner_ref}`.compile(trx),
        );
        const openRemaining = Number((remainingRow.rows[0] as { total: string }).total);
        if (openRemaining < heldFromHolds) {
          mismatches.push(
            `${account.account_type}:${account.owner_ref} held points exceed open lots: held=${heldFromHolds} openRemaining=${openRemaining}`,
          );
        }
      }
      if (stored !== rebuilt || heldStored !== heldFromHolds) {
        mismatches.push(
          `${account.account_type}:${account.owner_ref} stored=${stored} rebuilt=${rebuilt} heldStored=${heldStored} heldFromHolds=${heldFromHolds}`,
        );
      }
    }
    const zeroSum = await trx.executeQuery(
      sql`select t.txn_id from ledger_transaction t
          join ledger_posting p on p.tenant_id = t.tenant_id and p.txn_id = t.txn_id
          where t.tenant_id = ${tenantId}
          group by t.txn_id having sum(p.points) <> 0`.compile(trx),
    );
    const zeroSumViolations = zeroSum.rows.map((row) => String((row as { txn_id: string }).txn_id));
    return { mismatches, zeroSumViolations };
  });
}

/** Reads the transaction count for an idempotency key within a tenant. */
export async function txnCountByKey(harness: LedgerHarness, idempotencyKey: string, tenantId = harness.tenantId): Promise<number> {
  return withTenantTransaction(harness.db, tenantId, async (trx) => {
    const row = await trx.executeQuery(
      sql`select count(*)::int as n from ledger_transaction where tenant_id = ${tenantId} and idempotency_key = ${idempotencyKey}`.compile(trx),
    );
    return Number((row.rows[0] as { n: number }).n);
  });
}

/** An operation for the property sequences; the runner interprets it against the live balance. */
export type SequenceOp =
  | { readonly kind: 'earn'; readonly points: number }
  | { readonly kind: 'return'; readonly points: number }
  | { readonly kind: 'redeem'; readonly points: number }
  | { readonly kind: 'refund' }
  | { readonly kind: 'expire' }
  | { readonly kind: 'adjust'; readonly points: number };

export interface SequenceState {
  readonly earnedLineIds: string[];
  readonly redeemedIds: string[];
}

/**
 * Runs one generated sequence step through the real service. Balance-guarded
 * ops (redeem) sometimes deliberately overshoot so the named error codes are
 * exercised; everything lands inside the caller's transaction.
 */
export async function runSequenceOp(harness: LedgerHarness, state: SequenceState, op: SequenceOp): Promise<void> {
  const { db, tenantId, service, membershipId, campaignId } = harness;
  await withTenantTransaction(db, tenantId, async (trx) => {
    switch (op.kind) {
      case 'earn': {
        const lineId = uuidv7();
        await service.earn(trx, {
          membershipId, campaignId, lineId, points: op.points,
          explanation: { sequence: true },
          distributor: 'DLV', invoiceSeries: `FC/${Date.now()}`, invoiceNo: String(uuidv7()).slice(0, 8), line: String(state.earnedLineIds.length),
        });
        state.earnedLineIds.push(lineId);
        return;
      }
      case 'return': {
        const originalLineId = state.earnedLineIds.length > 0
          ? state.earnedLineIds[Math.floor(Math.random() * state.earnedLineIds.length)]
          : uuidv7();
        await service.returnDeduction(trx, {
          membershipId, campaignId, returnLineId: uuidv7(), originalLineId, points: op.points,
          distributor: 'DLV', returnSeries: `FCR/${Date.now()}`, returnNo: String(uuidv7()).slice(0, 8), line: '1',
        });
        return;
      }
      case 'redeem': {
        const balance = await service.getMembershipBalance(trx, tenantId, membershipId);
        const redemptionId = uuidv7();
        try {
          await service.hold(trx, { membershipId, redemptionId, points: op.points });
          await service.redeem(trx, { membershipId, redemptionId, points: op.points, provider: PROVIDER });
          state.redeemedIds.push(redemptionId);
        } catch (error) {
          // Overshooting is part of the generated space: the named code is
          // the expected outcome, and the transaction rolls back with it.
          if ((error as { apiCode?: string }).apiCode !== 'BALANCE_INSUFFICIENT') {
            throw error;
          }
        }
        return;
      }
      case 'refund': {
        if (state.redeemedIds.length === 0) {
          return;
        }
        const redemptionId = state.redeemedIds.splice(Math.floor(Math.random() * state.redeemedIds.length), 1)[0];
        try {
          await service.refund(trx, { membershipId, redemptionId });
        } catch (error) {
          if ((error as { apiCode?: string }).apiCode !== 'REDEEM_NOT_FOUND') {
            throw error;
          }
        }
        return;
      }
      case 'expire': {
        const now = new Date();
        const runMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
        await service.expire(trx, { membershipId, runMonth });
        return;
      }
      case 'adjust': {
        await service.adjust(trx, { membershipId, requestId: uuidv7(), points: op.points, reason: 'property sequence' });
        return;
      }
    }
  });
}

/** Runs one generated sequence end to end; the caller then checks the invariants. */
export async function runSequence(harness: LedgerHarness, ops: readonly SequenceOp[]): Promise<void> {
  const tracked: SequenceState = { earnedLineIds: [], redeemedIds: [] };
  for (const op of ops) {
    await runSequenceOp(harness, tracked, op);
  }
}
