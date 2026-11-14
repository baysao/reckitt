/**
 * The rule engine's shared types (spec rule-engine module section,
 * verbatim shapes). The module is pure: no database, no Nest. A new Rule
 * kind is a spec change - the union is exhaustive and every consumer
 * switches over it.
 *
 * Written assumption (recorded in plan 03-02): Tier is the confirmed
 * default ladder's codes (OQ11/D-005 - Thanh Vien, Bac, Vang, Kim cuong);
 * a tenant-defined extra tier would be a spec change. StagedLine carries
 * the canonical fields evaluation needs; the 0005 staged_line table
 * (phase 4) maps onto it. Exclusion lists are the caller's step-1 duty
 * (the legal list cannot be overridden and the caller drops excluded
 * SKUs/shops before evaluation); the engine's NOT_ELIGIBLE_RULE covers
 * window, scope and the stacking decision's outcome.
 */

export type Tier = 'THANH_VIEN' | 'BAC' | 'VANG' | 'KIM_CUONG';

export type Rule =
  | { kind: 'TIERED_SPEND'; tiers: { minAmount: number; points: number }[] }
  | { kind: 'FIXED_RATE'; pointsPerAmount: number; amountUnit: number }
  | { kind: 'SKU_BONUS'; skuIds: string[]; pointsPerUnit: number }
  | { kind: 'COMBO_BONUS'; skuIds: string[]; points: number }
  | { kind: 'TIER_MULTIPLIER'; multipliers: Record<Tier, number> }
  | { kind: 'CAP'; window: CapWindow; maxPoints: number };

export type CapWindow = 'INVOICE' | 'DAY' | 'WEEK' | 'MONTH' | 'CAMPAIGN';

export interface CampaignScope {
  readonly channels?: readonly string[];
  readonly outlet_types?: readonly string[];
  readonly territories?: readonly string[];
  readonly distributors?: readonly string[];
}

export interface CampaignVersion {
  campaignId: string;
  version: number;
  rules: Rule[];
  scope: CampaignScope;
  startsOn: string;
  endsOn: string;
  graceDays: number;
  stackable: boolean;
}

/** The canonical line fields evaluation needs (see the module docblock). */
export interface StagedLine {
  lineId: string;
  lineNo: number;
  skuId: string;
  quantity: number;
  /** Pre-tax line total after discount (the confirmed price basis default). */
  preTaxAmount: number;
  /** Post-tax line total; used only when the campaign's price basis says so. */
  postTaxAmount?: number;
  channel: string;
  outletType: string;
  territory: string;
  distributorCode: string;
}

export interface EvaluateInput {
  campaignVersion: CampaignVersion;
  invoiceDate: string;
  lines: StagedLine[];
  tierOnInvoiceDate: Tier;
  earnedSoFar: Record<CapWindow, number>;
}

export type LineStatus = 'EARNED' | 'NOT_ELIGIBLE_RULE' | 'CAPPED';

export interface Explanation {
  ruleIds: string[];
  campaignVersion: number;
  baseAmount: number;
  basePoints: number;
  multiplier: number;
  capApplied: CapWindow | null;
  steps: { step: number; label: string; points: number }[];
}

export interface LineResult {
  lineId: string;
  points: number;
  status: LineStatus;
  explanation: Explanation;
}

/** Price basis: the confirmed default is PRE_TAX (D-005). */
export type PriceBasis = 'PRE_TAX' | 'POST_TAX';

/** The line amount the engine rates on, per the campaign's price basis. */
export function lineAmount(line: StagedLine, basis: PriceBasis = 'PRE_TAX'): number {
  return basis === 'POST_TAX' ? line.postTaxAmount ?? line.preTaxAmount : line.preTaxAmount;
}

export function tierMultiplier(tier: Tier, multipliers: Record<Tier, number> | undefined): number {
  return multipliers?.[tier] ?? 1;
}
