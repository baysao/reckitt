import { sql } from 'kysely';
import { KyselyTx, uuidv7 } from '../../common/tenancy/tenant-context';

/**
 * The points-lot engine (schema.md lot rules, spec section 6 defaults).
 * Decision cores are pure and unit-testable; the appliers run on the
 * caller's open transaction. Only `remaining` is ever updated on
 * point_lot - the app grant is UPDATE (remaining) only, and consumption
 * rows are append-only.
 */

export interface OpenLot {
  readonly lotId: string;
  readonly remaining: number;
  readonly expiresOn: string;
  readonly sourceLineId: string | null;
}

export interface ConsumptionEntry {
  readonly lotId: string;
  readonly points: number;
}

export interface ConsumptionPlan {
  readonly entries: ConsumptionEntry[];
  /** Points the plan could not match to any open lot (a deduction larger than all lots). */
  readonly unmatched: number;
}

/**
 * Consumes lots in the order given until `points` is met. The caller owns
 * the ordering (oldest-first, or own-line-first for returns) - the plan is
 * order-agnostic on purpose, so one core backs every consumption rule.
 */
export function planConsumption(orderedLots: readonly OpenLot[], points: number): ConsumptionPlan {
  if (points < 0) {
    throw new Error(`planConsumption needs a non-negative point count, got ${points}`);
  }
  const entries: ConsumptionEntry[] = [];
  let left = points;
  for (const lot of orderedLots) {
    if (left <= 0) {
      break;
    }
    const taken = Math.min(lot.remaining, left);
    if (taken > 0) {
      entries.push({ lotId: lot.lotId, points: taken });
      left -= taken;
    }
  }
  return { entries, unmatched: left };
}

/** Oldest first: by expires_on, then by lot_id (schema.md lot ordering). */
export function oldestFirst(lots: readonly OpenLot[]): OpenLot[] {
  return [...lots].sort((a, b) => (a.expiresOn < b.expiresOn ? -1 : a.expiresOn > b.expiresOn ? 1 : a.lotId < b.lotId ? -1 : a.lotId > b.lotId ? 1 : 0));
}

/**
 * Return ordering: the lots opened by the original invoice line first
 * (oldest first among themselves), then the remaining open lots oldest
 * first (schema.md: a RETURN_DEDUCTION consumes its own invoice's lots
 * before the oldest).
 */
export function ownLineFirst(lots: readonly OpenLot[], originalLineId: string): OpenLot[] {
  const own = oldestFirst(lots.filter((lot) => lot.sourceLineId === originalLineId));
  const rest = oldestFirst(lots.filter((lot) => lot.sourceLineId !== originalLineId));
  return [...own, ...rest];
}

/**
 * Expiry plan: the run expires at most (candidates - held) points, so the
 * points of ACTIVE holds are never expired (aggregate protection - the
 * newest candidates survive). A hold released after its lot's expires_on
 * simply leaves the points as candidates for the next monthly run.
 */
export function planExpiry(orderedCandidates: readonly OpenLot[], heldPoints: number): ConsumptionPlan {
  if (heldPoints < 0) {
    throw new Error(`planExpiry needs a non-negative held total, got ${heldPoints}`);
  }
  const total = orderedCandidates.reduce((sum, lot) => sum + lot.remaining, 0);
  const expirable = Math.max(0, total - heldPoints);
  return planConsumption(orderedCandidates, expirable);
}

/**
 * Last day of the month `months` after the posting month (the section 6
 * default: a lot expires 12 months after the month it was posted, at the
 * end of that month).
 */
export function lotExpiryDate(postedAt: Date, months = 12): string {
  const year = postedAt.getUTCFullYear();
  const month = postedAt.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + months + 1, 0)).getUTCDate();
  const target = new Date(Date.UTC(year, month + months, lastDay));
  return target.toISOString().slice(0, 10);
}

export interface OpenLotCommand {
  readonly tenantId: string;
  readonly membershipId: string;
  readonly sourceTxnId: string;
  readonly campaignId: string | null;
  readonly sourceLineId: string | null;
  readonly points: number;
  /** ISO date (yyyy-mm-dd); OPENING_BALANCE passes its carried date. */
  readonly expiresOn: string;
}

/** Opens one lot for a positive posting (EARN, EARN_TOPUP, REFUND, positive ADJUSTMENT / OPENING_BALANCE). */
export async function openLot(trx: KyselyTx, command: OpenLotCommand): Promise<string> {
  const lotId = uuidv7();
  await trx.executeQuery(
    sql`insert into point_lot (tenant_id, lot_id, membership_id, source_txn_id, campaign_id, source_line_id, points, remaining, expires_on)
        values (${command.tenantId}, ${lotId}, ${command.membershipId}, ${command.sourceTxnId}, ${command.campaignId}, ${command.sourceLineId}, ${command.points}, ${command.points}, ${command.expiresOn}::date)`.compile(trx),
  );
  return lotId;
}

/**
 * Normalizes a pg value to yyyy-mm-dd. node-postgres parses a `date`
 * column as a JS Date at LOCAL midnight, so the UTC getters shift the day
 * (UTC+7 turns 2027-01-31 into 2027-01-30); the local date parts return
 * the stored date exactly. A timestamptz value keeps its own path (the
 * service reads posted_at via toISOString).
 */
export function toIsoDate(value: Date | string): string {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return value.slice(0, 10);
}

/** Loads the membership's open lots (remaining > 0), oldest first. */
export async function loadOpenLots(trx: KyselyTx, tenantId: string, membershipId: string): Promise<OpenLot[]> {
  const result = await trx.executeQuery(
    sql`select lot_id, remaining, expires_on, source_line_id from point_lot
        where tenant_id = ${tenantId} and membership_id = ${membershipId} and remaining > 0
        order by expires_on, lot_id`.compile(trx),
  );
  return result.rows.map((row) => {
    const lot = row as { lot_id: string; remaining: string | number; expires_on: Date | string; source_line_id: string | null };
    return {
      lotId: lot.lot_id,
      remaining: Number(lot.remaining),
      expiresOn: toIsoDate(lot.expires_on),
      sourceLineId: lot.source_line_id,
    };
  });
}

export interface ApplyConsumptionCommand {
  readonly tenantId: string;
  readonly txnId: string;
  readonly plan: ConsumptionPlan;
}

/**
 * Writes a consumption plan: one remaining update per lot (the only
 * UPDATE the grant allows on point_lot) and one append-only
 * point_lot_consumption row per (lot, txn).
 */
export async function applyConsumption(trx: KyselyTx, command: ApplyConsumptionCommand): Promise<void> {
  for (const entry of command.plan.entries) {
    await trx.executeQuery(
      sql`update point_lot set remaining = remaining - ${entry.points} where tenant_id = ${command.tenantId} and lot_id = ${entry.lotId}`.compile(trx),
    );
    await trx.executeQuery(
      sql`insert into point_lot_consumption (tenant_id, lot_id, txn_id, points) values (${command.tenantId}, ${entry.lotId}, ${command.txnId}, ${entry.points})`.compile(trx),
    );
  }
}
