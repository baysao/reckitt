import { evaluate } from './evaluate';
import { CampaignVersion, CapWindow, StagedLine, Tier } from './types';

/**
 * Return recalculation (spec section 8): rebuild the remaining invoice,
 * run the rule engine on what remains with the SAME campaign version as
 * the original, and the deduction per line is posted points minus
 * recalculated points minus deductions already made. The deduction is
 * never negative and never more than the posted points - a line cut at
 * the budget cap is never charged back for points it did not receive.
 */

export interface ReturnRecalculationInput {
  readonly campaignVersion: CampaignVersion;
  readonly invoiceDate: string;
  readonly tierOnInvoiceDate: Tier;
  /** The shop's earned-so-far in the cap windows at recalculation time. */
  readonly earnedSoFar: Record<CapWindow, number>;
  /** The invoice's lines AFTER the returns are applied (quantities reduced, returned lines dropped). */
  readonly remainingLines: readonly StagedLine[];
  /** Per original line: what was actually posted (EARN + EARN_TOPUP) and what earlier returns already deducted. */
  readonly posted: readonly { lineId: string; postedPoints: number; alreadyDeducted: number }[];
}

export interface ReturnDeduction {
  readonly lineId: string;
  readonly deduction: number;
}

export function recalculateReturn(input: ReturnRecalculationInput): ReturnDeduction[] {
  const recalculated = evaluate({
    campaignVersion: input.campaignVersion,
    invoiceDate: input.invoiceDate,
    lines: [...input.remainingLines],
    tierOnInvoiceDate: input.tierOnInvoiceDate,
    earnedSoFar: input.earnedSoFar,
  });
  const recalculatedByLine = new Map(recalculated.map((result) => [result.lineId, result.points]));
  return input.posted.map((line) => {
    const nowDue = recalculatedByLine.get(line.lineId) ?? 0;
    const deduction = Math.min(line.postedPoints, Math.max(0, line.postedPoints - nowDue - line.alreadyDeducted));
    return { lineId: line.lineId, deduction };
  });
}
