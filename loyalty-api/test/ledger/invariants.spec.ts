import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bootLedgerHarness,
  checkInvariants,
  destroyHarness,
  ledgerRuns,
  runSequence,
  SequenceOp,
} from './harness';

/**
 * The invariants property suite (plan 02-03, spec's ledger test table):
 * fast-check generates random sequences of earn, return, redeem, refund,
 * expire and adjust over the seeded membership, every step runs through
 * the real ledger service against the compose database, and after each
 * sequence the three invariants hold: the postings of every transaction
 * sum to zero, the projection equals the rebuild from postings (and held
 * equals the ACTIVE holds, so held points are never spendable), and the
 * sequences that drive the balance negative are accepted.
 *
 * LEDGER_RUNS caps the runs (100 locally, 10000 on the nightly).
 */
const opGen: fc.Arbitrary<SequenceOp> = fc.oneof(
  fc.record({ kind: fc.constant('earn' as const), points: fc.integer({ min: 1, max: 300 }) }),
  fc.record({ kind: fc.constant('return' as const), points: fc.integer({ min: 1, max: 200 }) }),
  fc.record({ kind: fc.constant('redeem' as const), points: fc.integer({ min: 1, max: 300 }) }),
  fc.constant({ kind: 'refund' as const } as SequenceOp),
  fc.constant({ kind: 'expire' as const } as SequenceOp),
  fc.record({ kind: fc.constant('adjust' as const), points: fc.integer({ min: -200, max: 200 }).filter((points) => points !== 0) }),
);

describe('ledger invariants (property, compose database)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
  }, 120000);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  it('every random sequence keeps postings zero-sum, the projection equal to its rebuild, and held points unspendable', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(opGen, { maxLength: 12 }), async (ops) => {
        await runSequence(harness, ops);
        const invariants = await checkInvariants(harness);
        expect(invariants.zeroSumViolations).toEqual([]);
        expect(invariants.mismatches).toEqual([]);
        // The sequences may drift the shared fixture negative (returns and
        // negative adjusts are part of the generated space); rebalance so
        // the seeded membership stays usable across runs.
        const { uuidv7, withTenantTransaction } = await import('../../src/common/tenancy/tenant-context');
        const balance = await withTenantTransaction(harness.db, harness.tenantId, (trx) =>
          harness.service.getMembershipBalance(trx, harness.tenantId, harness.membershipId));
        if (balance.balance < 0) {
          await withTenantTransaction(harness.db, harness.tenantId, (trx) =>
            harness.service.adjust(trx, { membershipId: harness.membershipId, requestId: uuidv7(), points: -balance.balance, reason: 'property rebalance' }));
        }
      }),
      { numRuns: ledgerRuns() },
    );
  }, 900000);

  it('a sequence that drives the balance negative is accepted and the negative balance blocks redeem', async () => {
    const { db, service, tenantId, membershipId } = harness;
    const { uuidv7, withTenantTransaction } = await import('../../src/common/tenancy/tenant-context');
    // Size the return off the live balance: the property sequences may
    // have left the fixture at any level, so a fixed return cannot
    // guarantee a negative result.
    const before = await withTenantTransaction(db, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    const points = before.balance + 5000;
    await withTenantTransaction(db, tenantId, async (trx) => {
      await service.returnDeduction(trx, {
        membershipId, campaignId: harness.campaignId, returnLineId: uuidv7(), originalLineId: uuidv7(), points,
        distributor: 'DLV', returnSeries: 'NEG', returnNo: String(Date.now()), line: '1',
      });
    });
    const balance = await withTenantTransaction(db, tenantId, (trx) => service.getMembershipBalance(trx, tenantId, membershipId));
    expect(balance.balance).toBeLessThan(0);
    // While the balance is below zero the redemption is blocked (spec
    // section 4): the gate is the hold, the flow's entry point.
    await expect(
      withTenantTransaction(db, tenantId, (trx) => service.hold(trx, { membershipId, redemptionId: uuidv7(), points: 1 })),
    ).rejects.toMatchObject({ apiCode: 'BALANCE_INSUFFICIENT' });
    const invariants = await checkInvariants(harness);
    expect(invariants.mismatches).toEqual([]);
    expect(invariants.zeroSumViolations).toEqual([]);
    // Restore the shared fixture: the seeded membership stays usable for
    // the suites that follow this file.
    await withTenantTransaction(db, tenantId, async (trx) => {
      await service.adjust(trx, { membershipId, requestId: uuidv7(), points, reason: 'test fixture restore' });
    });
  }, 300000);
});
