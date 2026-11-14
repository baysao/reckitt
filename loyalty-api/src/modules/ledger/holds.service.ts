import { sql } from 'kysely';
import { KyselyTx, uuidv7 } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';

/**
 * The hold lifecycle (spec section 4): a hold pins points while a voucher
 * may still be issued. It has no time-based expiry and ends only in a
 * final state - CAPTURED by the redeem that converts it, RELEASED by an
 * explicit release (the partner failed) or the refund that follows a
 * failure. Creating a hold raises account_balance.held in the same
 * transaction; the ledger service owns the balance deltas, this file owns
 * the point_hold rows and their transitions.
 */

/** Thrown when a hold is not ACTIVE for the transition the caller needs (409). */
export class HoldNotActiveError extends Error {
  constructor(public readonly redemptionId: string) {
    super(`no ACTIVE hold for redemption ${redemptionId}`);
    this.name = 'HoldNotActiveError';
    return Object.assign(this, apiError(409, 'HOLD_NOT_ACTIVE'));
  }
}

export interface HoldRow {
  readonly holdId: string;
  readonly membershipId: string;
  readonly redemptionId: string;
  readonly points: number;
  readonly status: 'ACTIVE' | 'CAPTURED' | 'RELEASED';
}

function toHoldRow(row: Record<string, unknown>): HoldRow {
  return {
    holdId: String(row.hold_id),
    membershipId: String(row.membership_id),
    redemptionId: String(row.redemption_id),
    points: Number(row.points),
    status: row.status as HoldRow['status'],
  };
}

async function selectHold(trx: KyselyTx, tenantId: string, redemptionId: string): Promise<HoldRow | undefined> {
  const result = await trx.executeQuery(
    sql`select hold_id, membership_id, redemption_id, points, status from point_hold
        where tenant_id = ${tenantId} and redemption_id = ${redemptionId}`.compile(trx),
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row ? toHoldRow(row) : undefined;
}

/**
 * Creates the hold for a redemption, or returns the existing ACTIVE hold
 * unchanged (UNIQUE (tenant_id, redemption_id) makes a repeated call
 * harmless). A CAPTURED or RELEASED hold for the same redemption is a
 * state conflict: a redemption id is never held twice across lifecycle
 * ends. `created` distinguishes the first call (the caller then applies
 * the held delta) from a repeat (the delta is already in the projection).
 */
export async function createHold(trx: KyselyTx, tenantId: string, membershipId: string, redemptionId: string, points: number): Promise<{ hold: HoldRow; created: boolean }> {
  const result = await trx.executeQuery(
    sql`insert into point_hold (tenant_id, hold_id, membership_id, redemption_id, points, status)
        values (${tenantId}, ${uuidv7()}, ${membershipId}, ${redemptionId}, ${points}, 'ACTIVE')
        on conflict (tenant_id, redemption_id) do nothing
        returning hold_id, membership_id, redemption_id, points, status`.compile(trx),
  );
  const inserted = result.rows[0] as Record<string, unknown> | undefined;
  if (inserted) {
    return { hold: toHoldRow(inserted), created: true };
  }
  const hold = await selectHold(trx, tenantId, redemptionId);
  if (!hold) {
    throw new Error(`point_hold insert for redemption ${redemptionId} produced no row`);
  }
  if (hold.status !== 'ACTIVE') {
    throw new HoldNotActiveError(redemptionId);
  }
  return { hold, created: false };
}

async function transitionHold(trx: KyselyTx, tenantId: string, redemptionId: string, status: HoldRow['status']): Promise<HoldRow> {
  const result = await trx.executeQuery(
    sql`update point_hold set status = ${status}
        where tenant_id = ${tenantId} and redemption_id = ${redemptionId} and status = 'ACTIVE'
        returning hold_id, membership_id, redemption_id, points, status`.compile(trx),
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    throw new HoldNotActiveError(redemptionId);
  }
  return toHoldRow(row);
}

/** redeem: converts the ACTIVE hold to CAPTURED. */
export async function captureHold(trx: KyselyTx, tenantId: string, redemptionId: string): Promise<HoldRow> {
  return transitionHold(trx, tenantId, redemptionId, 'CAPTURED');
}

/** release and refund: the ACTIVE hold ends as RELEASED. */
export async function releaseHoldRow(trx: KyselyTx, tenantId: string, redemptionId: string): Promise<HoldRow> {
  return transitionHold(trx, tenantId, redemptionId, 'RELEASED');
}
