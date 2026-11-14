import { StagedLine } from './types';

/**
 * The rounding-remainder allocator (spec, verbatim): points are rounded
 * down per line; for an invoice-level rule the leftover points from
 * rounding go to the line with the largest pre-tax amount, and to the
 * lowest line number on a tie. Per-line points are stored, and a return
 * reverses the stored points of its line, so returns never depend on
 * rounding again.
 */

export interface AllocationEntry {
  readonly lineId: string;
  points: number;
}

/**
 * Spreads `total` across the lines by pre-tax share, rounding each line
 * down and giving the remainder to the largest pre-tax amount (lowest
 * line number on a tie). The sum of the entries equals `total` exactly.
 * `amounts` is the per-line rated amount (the caller applies the price
 * basis); a zero-total spread returns zeros.
 */
export function allocateByValue(total: number, lines: readonly StagedLine[], amounts: ReadonlyMap<string, number>): AllocationEntry[] {
  if (!Number.isInteger(total) || total < 0) {
    throw new Error(`allocateByValue needs a non-negative integer total, got ${total}`);
  }
  if (lines.length === 0 || total === 0) {
    return lines.map((line) => ({ lineId: line.lineId, points: 0 }));
  }
  const sum = lines.reduce((acc, line) => acc + (amounts.get(line.lineId) ?? 0), 0);
  if (sum <= 0) {
    // No rated value to weight by: the whole total goes to the largest
    // amount line anyway (all zero - the lowest line number wins the tie).
    const winner = [...lines].sort((a, b) => a.lineNo - b.lineNo)[0]!;
    return lines.map((line) => ({ lineId: line.lineId, points: line.lineId === winner.lineId ? total : 0 }));
  }
  const raw = lines.map((line) => {
    const amount = amounts.get(line.lineId) ?? 0;
    return { line, exact: (amount / sum) * total };
  });
  const entries: AllocationEntry[] = raw.map(({ line, exact }) => ({ lineId: line.lineId, points: Math.floor(exact) }));
  let remainder = total - entries.reduce((acc, entry) => acc + entry.points, 0);
  const byLargestAmount = [...raw].sort((a, b) => {
    const amountDiff = (b.line ? (amounts.get(b.line.lineId) ?? 0) : 0) - (amounts.get(a.line.lineId) ?? 0);
    if (amountDiff !== 0) {
      return amountDiff;
    }
    return a.line.lineNo - b.line.lineNo;
  });
  let index = 0;
  while (remainder > 0 && byLargestAmount.length > 0) {
    const target = byLargestAmount[index % byLargestAmount.length]!;
    const entry = entries.find((entry) => entry.lineId === target.line.lineId)!;
    entry.points += 1;
    remainder -= 1;
    index += 1;
  }
  return entries;
}
