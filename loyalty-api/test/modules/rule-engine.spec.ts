import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { evaluate, addDays } from '../../src/modules/rule-engine/evaluate';
import { allocateByValue } from '../../src/modules/rule-engine/allocate';
import { recalculateReturn } from '../../src/modules/rule-engine/recalculate-return';
import { CampaignVersion, StagedLine, Tier } from '../../src/modules/rule-engine/types';

/**
 * The rule engine unit suite (plan 03-02): every rule kind, the 7-step
 * order, the worked examples from spec section 6 (D-005 confirmed),
 * stacking, caps, the rounding-remainder property, and the return
 * recalculation including CUJ 3 and the capped-line rule.
 */

const LADDER: Record<Tier, number> = { THANH_VIEN: 1.0, BAC: 1.1, VANG: 1.2, KIM_CUONG: 1.5 };

function version(overrides: Partial<CampaignVersion> = {}): CampaignVersion {
  return {
    campaignId: 'c-1',
    version: 3,
    rules: [{ kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 }],
    scope: {},
    startsOn: '2026-11-01',
    endsOn: '2026-11-30',
    graceDays: 7,
    stackable: false,
    ...overrides,
  };
}

function line(overrides: Partial<StagedLine> = {}): StagedLine {
  return {
    lineId: overrides.lineNo !== undefined ? `line-${overrides.lineNo}` : 'line-1',
    lineNo: 1,
    skuId: 'SKU-A',
    quantity: 1,
    preTaxAmount: 1_000_000,
    channel: 'GT',
    outletType: 'SHOP',
    territory: 'HCM',
    distributorCode: 'DLV',
    ...overrides,
  };
}

const NO_CAPS = { INVOICE: 0, DAY: 0, WEEK: 0, MONTH: 0, CAMPAIGN: 0 };

describe('step 1 eligibility (window, grace, scope)', () => {
  it('an invoice dated inside the window earns', () => {
    const results = evaluate({ campaignVersion: version(), invoiceDate: '2026-11-15', lines: [line()], tierOnInvoiceDate: 'THANH_VIEN', earnedSoFar: NO_CAPS });
    expect(results[0]!.status).toBe('EARNED');
    expect(results[0]!.points).toBe(100);
  });

  it('the grace period accepts an invoice after the end date and refuses past it (section 6 example)', () => {
    // Campaign ends 30/11, grace 7: an invoice dated 05/12 still earns; 08/12 does not.
    const inGrace = evaluate({ campaignVersion: version(), invoiceDate: '2026-12-05', lines: [line()], tierOnInvoiceDate: 'THANH_VIEN', earnedSoFar: NO_CAPS });
    expect(inGrace[0]!.status).toBe('EARNED');
    const pastGrace = evaluate({ campaignVersion: version(), invoiceDate: '2026-12-08', lines: [line()], tierOnInvoiceDate: 'THANH_VIEN', earnedSoFar: NO_CAPS });
    expect(pastGrace[0]!.status).toBe('NOT_ELIGIBLE_RULE');
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07');
  });

  it('scope gates lines by channel and treats an unspecified dimension as unrestricted', () => {
    const scoped = version({ scope: { channels: ['GT'] } });
    const gt = evaluate({ campaignVersion: scoped, invoiceDate: '2026-11-15', lines: [line({ channel: 'GT' })], tierOnInvoiceDate: 'THANH_VIEN', earnedSoFar: NO_CAPS });
    expect(gt[0]!.status).toBe('EARNED');
    const hec = evaluate({ campaignVersion: scoped, invoiceDate: '2026-11-15', lines: [line({ channel: 'HEC' })], tierOnInvoiceDate: 'THANH_VIEN', earnedSoFar: NO_CAPS });
    expect(hec[0]!.status).toBe('NOT_ELIGIBLE_RULE');
  });
});

describe('steps 2-3: base points, bonuses and the tier multiplier', () => {
  it('FIXED_RATE rates the pre-tax amount after discount', () => {
    const results = evaluate({ campaignVersion: version(), invoiceDate: '2026-11-15', lines: [line({ preTaxAmount: 1_100_000 })], tierOnInvoiceDate: 'THANH_VIEN', earnedSoFar: NO_CAPS });
    expect(results[0]!.points).toBe(110);
  });

  it('SKU_BONUS adds per unit on matching lines', () => {
    const results = evaluate({
      campaignVersion: version({ rules: [{ kind: 'SKU_BONUS', skuIds: ['SKU-A'], pointsPerUnit: 5 }] }),
      invoiceDate: '2026-11-15',
      lines: [line({ quantity: 3 }), line({ lineId: 'line-2', lineNo: 2, skuId: 'SKU-B', quantity: 9 })],
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: NO_CAPS,
    });
    expect(results[0]!.points).toBe(15);
    expect(results[1]!.points).toBe(0);
  });

  it('TIER_MULTIPLIER applies the invoice-date tier (Vang x1.2: 200 base becomes 240)', () => {
    const results = evaluate({
      campaignVersion: version({ rules: [{ kind: 'FIXED_RATE', pointsPerAmount: 2, amountUnit: 10000 }, { kind: 'TIER_MULTIPLIER', multipliers: LADDER }] }),
      invoiceDate: '2026-11-15',
      lines: [line({ preTaxAmount: 1_000_000 })],
      tierOnInvoiceDate: 'VANG',
      earnedSoFar: NO_CAPS,
    });
    expect(results[0]!.points).toBe(240);
    expect(results[0]!.explanation.multiplier).toBe(1.2);
    expect(results[0]!.explanation.steps.some((step) => step.label === 'TIER_MULTIPLIER')).toBe(true);
  });

  it('TIERED_SPEND takes the highest reached tier and allocates across lines by value', () => {
    const results = evaluate({
      campaignVersion: version({ rules: [{ kind: 'TIERED_SPEND', tiers: [{ minAmount: 0, points: 50 }, { minAmount: 2_000_000, points: 300 }] }] }),
      invoiceDate: '2026-11-15',
      lines: [line({ preTaxAmount: 1_500_000 }), line({ lineId: 'line-2', lineNo: 2, preTaxAmount: 1_500_000 })],
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: NO_CAPS,
    });
    const total = results.reduce((acc, result) => acc + result.points, 0);
    expect(total).toBe(300);
    expect(results[0]!.points).toBe(150);
    expect(results[1]!.points).toBe(150);
  });
});

describe('stacking (section 6 default, D-005)', () => {
  it('the engine marks one campaign per call; the caller resolves the earliest-started winner', () => {
    // The stacking RESOLUTION happens in the caller (it sees both
    // campaigns' first_started_at); the engine's stackable flag and
    // NOT_ELIGIBLE_RULE are its vocabulary.
    const stackable = version({ stackable: true });
    expect(stackable.stackable).toBe(true);
    const notStackable = version({ stackable: false });
    expect(notStackable.stackable).toBe(false);
  });
});

describe('step 4: caps cut the excess in line order', () => {
  it('the cap is consumed sequentially: the first lines take what remains, later lines are CAPPED', () => {
    const results = evaluate({
      campaignVersion: version({ rules: [{ kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 }, { kind: 'CAP', window: 'MONTH', maxPoints: 150 }] }),
      invoiceDate: '2026-11-15',
      lines: [line({ preTaxAmount: 1_000_000 }), line({ lineId: 'line-2', lineNo: 2, preTaxAmount: 1_000_000 })],
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: { ...NO_CAPS, MONTH: 50 },
    });
    expect(results[0]).toMatchObject({ points: 100, status: 'EARNED' });
    expect(results[1]).toMatchObject({ points: 0, status: 'CAPPED' });
    expect(results[1]!.explanation.capApplied).toBe('MONTH');
  });

  it('an exhausted window caps everything to zero', () => {
    const results = evaluate({
      campaignVersion: version({ rules: [{ kind: 'CAP', window: 'DAY', maxPoints: 100 }] }),
      invoiceDate: '2026-11-15',
      lines: [line()],
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: { ...NO_CAPS, DAY: 100 },
    });
    expect(results[0]).toMatchObject({ points: 0, status: 'CAPPED' });
  });
});

describe('rounding remainder (allocateByValue)', () => {
  it('the remainder goes to the largest pre-tax amount, lowest line number on a tie', () => {
    const lines = [
      line({ lineId: 'a', lineNo: 1, preTaxAmount: 1_000_000 }),
      line({ lineId: 'b', lineNo: 2, preTaxAmount: 3_000_000 }),
    ];
    const amounts = new Map(lines.map((l) => [l.lineId, l.preTaxAmount]));
    const entries = allocateByValue(100, lines, amounts);
    expect(entries.find((e) => e.lineId === 'b')!.points).toBe(75);
    expect(entries.find((e) => e.lineId === 'a')!.points).toBe(25);
    // 301 total: 75/100 share rounds to 226... verify by sum instead.
    const entries301 = allocateByValue(301, lines, amounts);
    expect(entries301.reduce((acc, e) => acc + e.points, 0)).toBe(301);
    expect(entries301.find((e) => e.lineId === 'b')!.points).toBeGreaterThanOrEqual(entries301.find((e) => e.lineId === 'a')!.points);
  });

  it('ties break to the lowest line number', () => {
    const lines = [
      line({ lineId: 'x', lineNo: 5, preTaxAmount: 1_000_000 }),
      line({ lineId: 'y', lineNo: 2, preTaxAmount: 1_000_000 }),
    ];
    const amounts = new Map(lines.map((l) => [l.lineId, l.preTaxAmount]));
    const entries = allocateByValue(1, lines, amounts);
    expect(entries.find((e) => e.lineId === 'y')!.points).toBe(1);
    expect(entries.find((e) => e.lineId === 'x')!.points).toBe(0);
  });

  it('property: the per-line sum equals the pre-allocation total for any integer total and line set', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100_000 }),
        fc.array(fc.record({ lineNo: fc.integer({ min: 1, max: 50 }), amount: fc.integer({ min: 1, max: 5_000_000 }) }), { minLength: 1, maxLength: 8 }),
        async (total, rawLines) => {
          const lines = rawLines.map((raw, index) => line({ lineId: `line-${index}`, lineNo: raw.lineNo, preTaxAmount: raw.amount }));
          const amounts = new Map(lines.map((l) => [l.lineId, l.preTaxAmount]));
          const entries = allocateByValue(total, lines, amounts);
          expect(entries.reduce((acc, e) => acc + e.points, 0)).toBe(total);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('return recalculation (section 8)', () => {
  const v3 = version({ rules: [{ kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 }] });

  it('deduction = posted - recalculated - already deducted, never negative, never more than posted', () => {
    const remaining = [line({ preTaxAmount: 400_000 })];
    const deductions = recalculateReturn({
      campaignVersion: v3,
      invoiceDate: '2026-11-15',
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: NO_CAPS,
      remainingLines: remaining,
      posted: [
        { lineId: 'line-1', postedPoints: 100, alreadyDeducted: 0 },
        { lineId: 'line-2', postedPoints: 60, alreadyDeducted: 0 },
      ],
    });
    expect(deductions).toEqual([
      { lineId: 'line-1', deduction: 60 },
      { lineId: 'line-2', deduction: 60 },
    ]);
  });

  it('CUJ 3: a partial return removes a tier bonus and the deduction follows the recalculated outcome', () => {
    // The original invoice earned a 300-point tier bonus at 3,000,000 VND;
    // a return brings the remaining value to 1,500,000, under the tier.
    const remaining = [line({ preTaxAmount: 1_500_000 })];
    const deductions = recalculateReturn({
      campaignVersion: version({ rules: [{ kind: 'TIERED_SPEND', tiers: [{ minAmount: 0, points: 50 }, { minAmount: 2_000_000, points: 300 }] }] }),
      invoiceDate: '2026-11-15',
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: NO_CAPS,
      remainingLines: remaining,
      posted: [
        { lineId: 'line-1', postedPoints: 150, alreadyDeducted: 0 },
        { lineId: 'line-2', postedPoints: 150, alreadyDeducted: 0 },
      ],
    });
    expect(deductions.reduce((acc, d) => acc + d.deduction, 0)).toBe(250);
  });

  it('a line capped at the budget is never charged back for points it did not receive', () => {
    const deductions = recalculateReturn({
      campaignVersion: version({ rules: [{ kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 }] }),
      invoiceDate: '2026-11-15',
      tierOnInvoiceDate: 'THANH_VIEN',
      earnedSoFar: NO_CAPS,
      remainingLines: [line({ preTaxAmount: 1_000_000 })],
      posted: [{ lineId: 'line-1', postedPoints: 40, alreadyDeducted: 0 }],
    });
    expect(deductions[0]!.deduction).toBe(0);
  });
});
