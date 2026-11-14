import { allocateByValue } from './allocate';
import { CapWindow, CampaignVersion, EvaluateInput, Explanation, LineResult, lineAmount, tierMultiplier } from './types';

/**
 * The rule engine's evaluation (spec section 6, the 7-step order). Pure:
 * the caller reads tierOnInvoiceDate from membership_tier_history and
 * earnedSoFar from campaign_earned, applies the exclusion lists (step 1's
 * legal-list half) and resolves stacking between campaigns (earliest
 * started wins) before calling - the engine sees one campaign version and
 * marks its outcome EARNED / NOT_ELIGIBLE_RULE / CAPPED. `lines` arrive in
 * section 7's fixed order; the cap consumes that order.
 *
 * Confirmed semantics (D-005): pre-tax line total after discount unless
 * the campaign says post-tax; every amount rounds down to whole points;
 * the multiplier applies at step 4 from tierOnInvoiceDate; caps cut the
 * excess per window.
 */

function inWindow(invoiceDate: string, version: { startsOn: string; endsOn: string; graceDays: number }): boolean {
  const graceEnd = addDays(version.endsOn, version.graceDays);
  return version.startsOn <= invoiceDate && invoiceDate <= graceEnd;
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function scopeMatches(lines: readonly { channel: string; outletType: string; territory: string; distributorCode: string }[], scope: CampaignVersion['scope'], invoiceDate: string): (line: { channel: string; outletType: string; territory: string; distributorCode: string }) => boolean {
  void lines;
  void invoiceDate;
  const dimension = (wanted: readonly string[] | undefined, actual: string): boolean => !wanted || wanted.length === 0 || wanted.includes(actual);
  return (line) => dimension(scope.channels, line.channel)
    && dimension(scope.outlet_types, line.outletType)
    && dimension(scope.territories, line.territory)
    && dimension(scope.distributors, line.distributorCode);
}

function tieredSpendPoints(tiers: readonly { minAmount: number; points: number }[], invoiceTotal: number): number {
  const applicable = tiers.filter((tier) => invoiceTotal >= tier.minAmount);
  if (applicable.length === 0) {
    return 0;
  }
  return applicable.reduce((best, tier) => (tier.points > best.points ? tier : best), applicable[0]!).points;
}

export function evaluate(input: EvaluateInput): LineResult[] {
  const { campaignVersion: version, invoiceDate, lines, tierOnInvoiceDate, earnedSoFar } = input;
  const dateEligible = inWindow(invoiceDate, version);
  const scopeOk = scopeMatches(lines, version.scope, invoiceDate);

  const invoiceTotal = lines.reduce((acc, line) => acc + lineAmount(line, 'PRE_TAX'), 0);
  const rules = version.rules;
  const tiered = rules.find((rule) => rule.kind === 'TIERED_SPEND');
  const fixed = rules.find((rule) => rule.kind === 'FIXED_RATE');
  const skuBonus = rules.find((rule) => rule.kind === 'SKU_BONUS');
  const combo = rules.find((rule) => rule.kind === 'COMBO_BONUS');
  const multiplierRule = rules.find((rule) => rule.kind === 'TIER_MULTIPLIER');
  const cap = rules.find((rule) => rule.kind === 'CAP');
  const multiplier = tierMultiplier(tierOnInvoiceDate, multiplierRule?.kind === 'TIER_MULTIPLIER' ? multiplierRule.multipliers : undefined);

  const ruleIds = rules.map((rule) => `${rule.kind}`);
  const invoiceLevelLines = lines.filter((line) => lineAmount(line, 'PRE_TAX') > 0);

  // Step 2-3: base points. Per-line rules first, then invoice-level rules
  // allocated by value. The multiplier applies to everything (step 4 in
  // the numbered order).
  const perLineBase = new Map<string, { points: number; steps: { step: number; label: string; points: number }[] }>();
  for (const line of lines) {
    perLineBase.set(line.lineId, { points: 0, steps: [] });
  }
  let invoiceLevelPoints = 0;

  if (fixed) {
    for (const line of lines) {
      const entry = perLineBase.get(line.lineId)!;
      const points = Math.floor(lineAmount(line, 'PRE_TAX') / fixed.amountUnit) * fixed.pointsPerAmount;
      entry.points += points;
      entry.steps.push({ step: 2, label: 'FIXED_RATE', points });
    }
  }
  if (skuBonus) {
    for (const line of lines) {
      if (skuBonus.skuIds.includes(line.skuId)) {
        const entry = perLineBase.get(line.lineId)!;
        const points = line.quantity * skuBonus.pointsPerUnit;
        entry.points += points;
        entry.steps.push({ step: 2, label: 'SKU_BONUS', points });
      }
    }
  }
  if (tiered) {
    const points = tieredSpendPoints(tiered.tiers, invoiceTotal);
    invoiceLevelPoints += points;
    for (const line of lines) {
      perLineBase.get(line.lineId)!.steps.push({ step: 2, label: 'TIERED_SPEND', points });
    }
  }
  if (combo) {
    const hasAll = combo.skuIds.every((skuId) => lines.some((line) => line.skuId === skuId));
    if (hasAll) {
      invoiceLevelPoints += combo.points;
      for (const line of lines) {
        perLineBase.get(line.lineId)!.steps.push({ step: 2, label: 'COMBO_BONUS', points: combo.points });
      }
    }
  }
  for (const line of lines) {
    const entry = perLineBase.get(line.lineId)!;
    const base = entry.points;
    const multiplied = Math.floor(base * multiplier);
    entry.points = multiplied;
    entry.steps.push({ step: 3, label: 'TIER_MULTIPLIER', points: multiplied - base });
  }

  const invoiceAllocated = allocateByValue(invoiceLevelPoints, invoiceLevelLines, new Map(invoiceLevelLines.map((line) => [line.lineId, lineAmount(line, 'PRE_TAX')])));
  for (const entry of invoiceAllocated) {
    if (entry.points > 0) {
      const perLine = perLineBase.get(entry.lineId)!;
      perLine.points += entry.points;
      perLine.steps.push({ step: 5, label: 'ALLOCATED', points: entry.points });
    }
  }

  // Step 4 (numbered): earning caps cut the excess per window. The cap is
  // per shop per window; earnedSoFar carries what the shop already earned
  // in each window for this campaign. The cap budget is consumed
  // SEQUENTIALLY in the caller's line order (section 7's fixed order -
  // invoice date, then distributor, series and number, then line): the
  // first lines take what remains, later lines are CAPPED.
  let capRemaining = cap ? cap.maxPoints - (earnedSoFar[cap.window] ?? 0) : Number.POSITIVE_INFINITY;
  const capWindow: CapWindow | null = cap?.window ?? null;

  const results: LineResult[] = lines.map((line) => {
    const entry = perLineBase.get(line.lineId)!;
    const base: Explanation = {
      ruleIds,
      campaignVersion: version.version,
      baseAmount: lineAmount(line, 'PRE_TAX'),
      basePoints: entry.points,
      multiplier,
      capApplied: null,
      steps: entry.steps,
    };
    if (!dateEligible || !scopeOk(line)) {
      return { lineId: line.lineId, points: 0, status: 'NOT_ELIGIBLE_RULE', explanation: { ...base, steps: [] } };
    }
    if (capRemaining <= 0) {
      return { lineId: line.lineId, points: 0, status: 'CAPPED', explanation: { ...base, capApplied: capWindow } };
    }
    let points = entry.points;
    if (cap && points > capRemaining) {
      base.capApplied = cap.window;
      base.steps.push({ step: 4, label: 'CAP', points: Math.max(0, capRemaining) });
      points = Math.max(0, capRemaining);
    }
    if (cap) {
      capRemaining -= points;
    }
    return { lineId: line.lineId, points, status: 'EARNED', explanation: base };
  });

  return results;
}
