import { describe, expect, it } from 'vitest';
import {
  adjustKey,
  earnKey,
  earnTopupKey,
  expireKey,
  fundKey,
  openingBalanceKey,
  redeemKey,
  refundKey,
  returnDeductionKey,
} from '../../src/modules/ledger/idempotency-keys';
import {
  lotExpiryDate,
  oldestFirst,
  ownLineFirst,
  planConsumption,
  planExpiry,
} from '../../src/modules/ledger/lots';
import { foldDeltas } from '../../src/modules/ledger/balance.query';

/**
 * Unit tests over the ledger's pure decision cores: the nine idempotency
 * key formats (spec section 4, verbatim), the lot consumption planning
 * (schema.md lot rules), the expiry plan's held-protection, and the
 * projection delta fold. The DB-backed behavior lives in
 * test/ledger/ledger-smoke.spec.ts.
 */

describe('idempotency key formats (spec section 4, verbatim)', () => {
  it('builds the EARN key', () => {
    expect(earnKey('DLV', 'AA/2026', '0001234', '3', 'c-uuid')).toBe('earn:DLV:AA/2026:0001234:3:c-uuid');
  });

  it('builds the EARN_TOPUP key from the earn key and budget version', () => {
    expect(earnTopupKey('earn:DLV:AA/2026:0001234:3:c-uuid', 2)).toBe('topup:earn:DLV:AA/2026:0001234:3:c-uuid:2');
  });

  it('builds the RETURN_DEDUCTION key', () => {
    expect(returnDeductionKey('DLV', 'RR/2026', '0007777', '3', 'c-uuid')).toBe('return:DLV:RR/2026:0007777:3:c-uuid');
  });

  it('builds the REDEEM, REFUND, EXPIRE, ADJUSTMENT, BUDGET_FUND and OPENING_BALANCE keys', () => {
    expect(redeemKey('r-1')).toBe('redeem:r-1');
    expect(refundKey('r-1')).toBe('refund:r-1');
    expect(expireKey('m-1', '2026-04')).toBe('expire:m-1:2026-04');
    expect(adjustKey('req-9')).toBe('adjust:req-9');
    expect(fundKey('c-uuid', 3)).toBe('fund:c-uuid:3');
    expect(openingBalanceKey('batch-1', 'm-1')).toBe('opening:batch-1:m-1');
  });
});

describe('planConsumption (schema.md lot rules)', () => {
  const lots = [
    { lotId: 'lot-b', remaining: 200, expiresOn: '2026-03-31', sourceLineId: 'line-b' },
    { lotId: 'lot-a', remaining: 500, expiresOn: '2026-01-31', sourceLineId: 'line-a' },
  ];

  it('consumes in the order given and stops exactly at the points asked', () => {
    const plan = planConsumption(lots, 600);
    expect(plan.entries).toEqual([
      { lotId: 'lot-b', points: 200 },
      { lotId: 'lot-a', points: 400 },
    ]);
    expect(plan.unmatched).toBe(0);
  });

  it('reports the unmatched remainder when the deduction exceeds every open lot', () => {
    const plan = planConsumption(lots, 900);
    expect(plan.entries).toEqual([
      { lotId: 'lot-b', points: 200 },
      { lotId: 'lot-a', points: 500 },
    ]);
    expect(plan.unmatched).toBe(200);
  });

  it('refuses a negative point count', () => {
    expect(() => planConsumption(lots, -1)).toThrow(/non-negative/);
  });
});

describe('ownLineFirst (a return consumes its own invoice lots first)', () => {
  it('orders own-line lots oldest-first, then the rest oldest-first', () => {
    const lots = [
      { lotId: 'lot-2', remaining: 100, expiresOn: '2026-02-28', sourceLineId: 'line-x' },
      { lotId: 'lot-3', remaining: 100, expiresOn: '2026-05-31', sourceLineId: 'line-a' },
      { lotId: 'lot-1', remaining: 100, expiresOn: '2026-01-31', sourceLineId: 'line-a' },
      { lotId: 'lot-4', remaining: 100, expiresOn: '2026-03-31', sourceLineId: 'line-y' },
    ];
    expect(ownLineFirst(lots, 'line-a').map((lot) => lot.lotId)).toEqual(['lot-1', 'lot-3', 'lot-2', 'lot-4']);
  });
});

describe('planExpiry (held points are never expired)', () => {
  it('expires at most candidates minus held, oldest first', () => {
    const candidates = [
      { lotId: 'lot-1', remaining: 500, expiresOn: '2026-03-31', sourceLineId: null },
      { lotId: 'lot-2', remaining: 200, expiresOn: '2026-03-31', sourceLineId: null },
    ];
    const plan = planExpiry(candidates, 200);
    expect(plan.entries).toEqual([{ lotId: 'lot-1', points: 500 }]);
    expect(plan.unmatched).toBe(0);
  });

  it('writes nothing when every candidate point is held', () => {
    const candidates = [{ lotId: 'lot-1', remaining: 2000, expiresOn: '2026-03-31', sourceLineId: null }];
    expect(planExpiry(candidates, 2000).entries).toEqual([]);
  });
});

describe('oldestFirst (REDEEM and EXPIRE order)', () => {
  it('breaks expires_on ties by lot_id', () => {
    const lots = [
      { lotId: 'lot-z', remaining: 100, expiresOn: '2026-01-31', sourceLineId: null },
      { lotId: 'lot-a', remaining: 100, expiresOn: '2026-01-31', sourceLineId: null },
    ];
    expect(oldestFirst(lots).map((lot) => lot.lotId)).toEqual(['lot-a', 'lot-z']);
  });
});

describe('lotExpiryDate (section 6 default)', () => {
  it('expires a lot at the end of the month, 12 months after the posting month', () => {
    expect(lotExpiryDate(new Date('2026-01-10T10:00:00Z'))).toBe('2027-01-31');
    expect(lotExpiryDate(new Date('2026-03-31T23:59:59Z'))).toBe('2027-03-31');
  });
});

describe('foldDeltas', () => {
  it('folds repeated accounts into one delta', () => {
    const folded = foldDeltas([
      { accountId: 'a', balance: 10, held: 0 },
      { accountId: 'a', balance: 5, held: -4 },
      { accountId: 'b', balance: 1, held: 2 },
    ]);
    expect(folded).toEqual([
      { accountId: 'a', balance: 15, held: -4 },
      { accountId: 'b', balance: 1, held: 2 },
    ]);
  });
});
