import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { KyselyTx, uuidv7 } from '../../common/tenancy/tenant-context';
import { EventPublisher } from '../../common/events/publish';
import { LedgerPostingType } from '../../common/events/events';
import { apiError } from '../shared/api-boundary';
import { applyBalanceDelta, foldDeltas, membershipBalance, BalanceDelta } from './balance.query';
import { captureHold, createHold, HoldRow, releaseHoldRow } from './holds.service';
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
} from './idempotency-keys';
import { applyConsumption, loadOpenLots, lotExpiryDate, oldestFirst, openLot, ownLineFirst, planConsumption, planExpiry } from './lots';

/**
 * The ledger module (spec section 4, src/modules/ledger): the ONLY writer
 * of the ledger tables. One method per transaction type; each takes the
 * caller's open transaction first (the kernel rule - a posting lives and
 * dies with the business change it belongs to), checks the idempotency
 * key, locks the involved accounts in ascending account_id order, inserts
 * the transaction and its balanced postings, applies the lot rules,
 * updates the balance projection, publishes LedgerPosted and returns the
 * posted (or, on a repeated key, the existing) transaction.
 *
 * Command shapes are the spec's signatures plus the fields the idempotency
 * key table and the per-provider redeemed account need that the signatures'
 * domain parameters do not carry (the invoice context for EARN keys, the
 * provider for REDEEM, the budget version for TOPUP and FUND). Callers -
 * the nightly processing (phase 3) and the redemption flow - hold those
 * values; the ledger derives nothing silently.
 */

export interface Txn {
  readonly txnId: string;
  readonly txnType: LedgerPostingType;
  readonly idempotencyKey: string;
  readonly membershipId: string | null;
  readonly campaignId: string | null;
  readonly sourceRef: string | null;
  readonly postedAt: string;
}

/** Thrown when a hold or redeem asks for more than balance minus held (422). */
export class BalanceInsufficientError extends Error {
  constructor(public readonly available: number, public readonly requested: number) {
    super(`available ${available} points is less than the requested ${requested}`);
    this.name = 'BalanceInsufficientError';
    return Object.assign(this, apiError(422, 'BALANCE_INSUFFICIENT', [
      { field: 'points', issue: `requested ${requested} > available ${available}` },
    ]));
  }
}

/** Thrown when a redeem's points differ from the hold it converts (422). */
export class RedeemMismatchError extends Error {
  constructor(public readonly held: number, public readonly requested: number) {
    super(`the hold for this redemption covers ${held} points, not ${requested}`);
    this.name = 'RedeemMismatchError';
    return Object.assign(this, apiError(422, 'REDEEM_MISMATCH'));
  }
}

/** Thrown when a refund finds no REDEEM transaction for its redemption (409). */
export class RedeemNotFoundError extends Error {
  constructor(public readonly redemptionId: string) {
    super(`no REDEEM transaction exists for redemption ${redemptionId}`);
    this.name = 'RedeemNotFoundError';
    return Object.assign(this, apiError(409, 'REDEEM_NOT_FOUND'));
  }
}

/** Thrown when an account the posting needs was never provisioned (an invariant break, not a client error). */
export class LedgerAccountMissingError extends Error {
  constructor(accountType: string, ownerRef: string) {
    super(`ledger account ${accountType}:${ownerRef} does not exist; provisioning must run in the same transaction as the event that needs it`);
    this.name = 'LedgerAccountMissingError';
  }
}

/**
 * Thrown when a concurrent transaction with the SAME idempotency key won
 * the UNIQUE (tenant_id, idempotency_key) insert race. The losing
 * transaction is aborted by PostgreSQL and can only roll back; the caller
 * retries the operation and the retry's key check returns the winner's
 * transaction with nothing inserted.
 */
export class LedgerDuplicatePostError extends Error {
  constructor(public readonly idempotencyKey: string) {
    super(`a concurrent transaction already posted idempotency key ${idempotencyKey}; retry the call to return it`);
    this.name = 'LedgerDuplicatePostError';
  }
}

function pointsPositive(points: number): void {
  if (!Number.isInteger(points) || points <= 0) {
    throw Object.assign(new Error(`points must be a positive integer, got ${points}`), apiError(422, 'RULE_INVALID'));
  }
}

interface TxnRow {
  readonly txn_id: string;
  readonly txn_type: LedgerPostingType;
  readonly idempotency_key: string;
  readonly membership_id: string | null;
  readonly campaign_id: string | null;
  readonly source_ref: string | null;
  readonly posted_at: Date | string;
}

function toTxn(row: TxnRow): Txn {
  return {
    txnId: row.txn_id,
    txnType: row.txn_type,
    idempotencyKey: row.idempotency_key,
    membershipId: row.membership_id,
    campaignId: row.campaign_id,
    sourceRef: row.source_ref,
    postedAt: (row.posted_at instanceof Date ? row.posted_at : new Date(row.posted_at)).toISOString(),
  };
}

@Injectable()
export class LedgerService {
  constructor(@Inject('LOYALTY_EVENT_PUBLISHER') private readonly publisher: EventPublisher) {}

  // ─── shared internals ────────────────────────────────────────────────

  private async resolveAccount(trx: KyselyTx, tenantId: string, accountType: string, ownerRef: string): Promise<string> {
    const result = await trx.executeQuery(
      sql`select account_id from ledger_account
          where tenant_id = ${tenantId} and account_type = ${accountType} and owner_ref = ${ownerRef}`.compile(trx),
    );
    const row = result.rows[0] as { account_id?: string } | undefined;
    if (!row?.account_id) {
      throw new LedgerAccountMissingError(accountType, ownerRef);
    }
    return row.account_id;
  }

  private async resolveTenantAccount(trx: KyselyTx, tenantId: string, accountType: 'issuer' | 'expired' | 'adjustment' | 'migration'): Promise<string> {
    return this.resolveAccount(trx, tenantId, accountType, 'tenant');
  }

  /**
   * Locks the involved account rows in ascending account_id order (spec
   * section 4): the one order for batch and live paths, so concurrent
   * transactions serialize instead of deadlocking.
   */
  private async lockAccounts(trx: KyselyTx, tenantId: string, accountIds: readonly string[]): Promise<void> {
    const ordered = [...new Set(accountIds)].sort();
    if (ordered.length === 0) {
      return;
    }
    await trx.executeQuery(
      sql`select account_id from ledger_account
          where tenant_id = ${tenantId} and account_id in (${sql.join(ordered.map((id) => sql`${id}`), sql`, `)})
          order by account_id for update`.compile(trx),
    );
  }

  private async selectExistingTxn(trx: KyselyTx, tenantId: string, idempotencyKey: string): Promise<Txn | undefined> {
    const result = await trx.executeQuery(
      sql`select txn_id, txn_type, idempotency_key, membership_id, campaign_id, source_ref, posted_at from ledger_transaction
          where tenant_id = ${tenantId} and idempotency_key = ${idempotencyKey}`.compile(trx),
    );
    const row = result.rows[0] as TxnRow | undefined;
    return row ? toTxn(row) : undefined;
  }

  private async insertTxn(
    trx: KyselyTx,
    tenantId: string,
    txnType: LedgerPostingType,
    idempotencyKey: string,
    columns: {
      membershipId: string | null;
      campaignId: string | null;
      campaignVersion: number | null;
      ruleId: string | null;
      ruleVersion: number | null;
      sourceLineId: string | null;
      sourceRef: string | null;
      explanation: Record<string, unknown> | null;
    },
  ): Promise<Txn> {
    const txnId = uuidv7();
    try {
      const result = await trx.executeQuery(
        sql`insert into ledger_transaction
              (tenant_id, txn_id, txn_type, idempotency_key, membership_id, campaign_id, campaign_version, rule_id, rule_version, source_line_id, source_ref, explanation)
            values (${tenantId}, ${txnId}, ${txnType}, ${idempotencyKey}, ${columns.membershipId}, ${columns.campaignId}, ${columns.campaignVersion},
                    ${columns.ruleId}, ${columns.ruleVersion}, ${columns.sourceLineId}, ${columns.sourceRef},
                    ${columns.explanation === null ? null : JSON.stringify(columns.explanation)}::jsonb)
            returning txn_id, txn_type, idempotency_key, membership_id, campaign_id, source_ref, posted_at`.compile(trx),
      );
      return toTxn(result.rows[0] as TxnRow);
    } catch (error) {
      const pgError = error as { code?: string; constraint?: string };
      if (pgError?.code === '23505' && (!pgError.constraint || pgError.constraint.includes('idempotency_key'))) {
        throw new LedgerDuplicatePostError(idempotencyKey);
      }
      throw error;
    }
  }

  private async insertPosting(trx: KyselyTx, tenantId: string, txnId: string, accountId: string, points: number, postedAt: string): Promise<void> {
    await trx.executeQuery(
      sql`insert into ledger_posting (tenant_id, posting_id, txn_id, account_id, points, posted_at)
          values (${tenantId}, ${uuidv7()}, ${txnId}, ${accountId}, ${points}, ${postedAt})`.compile(trx),
    );
  }

  private async postBalances(trx: KyselyTx, tenantId: string, deltas: readonly BalanceDelta[]): Promise<void> {
    for (const delta of foldDeltas(deltas)) {
      await applyBalanceDelta(trx, tenantId, delta);
    }
  }

  private async publishPosted(trx: KyselyTx, tenantId: string, txn: Txn, points: number, correlationId: string): Promise<void> {
    await this.publisher.publish(trx, 'LedgerPosted', {
      tenantId,
      correlationId,
      txnId: txn.txnId,
      type: txn.txnType,
      membershipId: txn.membershipId,
      points,
      campaignId: txn.campaignId,
    });
  }

  // ─── earn / earnTopup ────────────────────────────────────────────────

  async earn(trx: KyselyTx, command: {
    membershipId: string;
    campaignId: string;
    lineId: string;
    points: number;
    explanation: Record<string, unknown>;
    /** EARN key context: earn:{distributor}:{invoice_series}:{invoice_no}:{line}:{campaign_id} */
    distributor: string;
    invoiceSeries: string;
    invoiceNo: string;
    line: string;
    ruleId?: string | null;
    ruleVersion?: number | null;
    campaignVersion?: number | null;
    correlationId?: string;
  }): Promise<Txn> {
    pointsPositive(command.points);
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = earnKey(command.distributor, command.invoiceSeries, command.invoiceNo, command.line, command.campaignId);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const budget = await this.resolveAccount(trx, tenantId, 'campaign_budget', command.campaignId);
    await this.lockAccounts(trx, tenantId, [shopPoints, budget]);
    const txn = await this.insertTxn(trx, tenantId, 'EARN', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: command.campaignId,
      campaignVersion: command.campaignVersion ?? null,
      ruleId: command.ruleId ?? null,
      ruleVersion: command.ruleVersion ?? null,
      sourceLineId: command.lineId,
      sourceRef: null,
      explanation: command.explanation,
    });
    await this.insertPosting(trx, tenantId, txn.txnId, budget, -command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, command.points, txn.postedAt);
    await openLot(trx, {
      tenantId,
      membershipId: command.membershipId,
      sourceTxnId: txn.txnId,
      campaignId: command.campaignId,
      sourceLineId: command.lineId,
      points: command.points,
      expiresOn: lotExpiryDate(new Date(txn.postedAt)),
    });
    await this.postBalances(trx, tenantId, [
      { accountId: budget, balance: -command.points, held: 0 },
      { accountId: shopPoints, balance: command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  async earnTopup(trx: KyselyTx, command: {
    membershipId: string;
    campaignId: string;
    lineId: string;
    points: number;
    explanation: Record<string, unknown>;
    /** The original line's EARN key, built with earnKey(...). */
    earnKeyValue: string;
    budgetVersion: number;
    ruleId?: string | null;
    ruleVersion?: number | null;
    campaignVersion?: number | null;
    correlationId?: string;
  }): Promise<Txn> {
    pointsPositive(command.points);
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = earnTopupKey(command.earnKeyValue, command.budgetVersion);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const budget = await this.resolveAccount(trx, tenantId, 'campaign_budget', command.campaignId);
    await this.lockAccounts(trx, tenantId, [shopPoints, budget]);
    const txn = await this.insertTxn(trx, tenantId, 'EARN_TOPUP', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: command.campaignId,
      campaignVersion: command.campaignVersion ?? null,
      ruleId: command.ruleId ?? null,
      ruleVersion: command.ruleVersion ?? null,
      sourceLineId: command.lineId,
      sourceRef: null,
      explanation: command.explanation,
    });
    await this.insertPosting(trx, tenantId, txn.txnId, budget, -command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, command.points, txn.postedAt);
    await openLot(trx, {
      tenantId,
      membershipId: command.membershipId,
      sourceTxnId: txn.txnId,
      campaignId: command.campaignId,
      sourceLineId: command.lineId,
      points: command.points,
      expiresOn: lotExpiryDate(new Date(txn.postedAt)),
    });
    await this.postBalances(trx, tenantId, [
      { accountId: budget, balance: -command.points, held: 0 },
      { accountId: shopPoints, balance: command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  // ─── returnDeduction ─────────────────────────────────────────────────

  async returnDeduction(trx: KyselyTx, command: {
    membershipId: string;
    campaignId: string;
    returnLineId: string;
    originalLineId: string;
    points: number;
    /** RETURN key context: return:{distributor}:{return_series}:{return_no}:{line}:{campaign_id} */
    distributor: string;
    returnSeries: string;
    returnNo: string;
    line: string;
    ruleId?: string | null;
    ruleVersion?: number | null;
    campaignVersion?: number | null;
    correlationId?: string;
  }): Promise<Txn> {
    pointsPositive(command.points);
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = returnDeductionKey(command.distributor, command.returnSeries, command.returnNo, command.line, command.campaignId);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const budget = await this.resolveAccount(trx, tenantId, 'campaign_budget', command.campaignId);
    await this.lockAccounts(trx, tenantId, [shopPoints, budget]);
    const txn = await this.insertTxn(trx, tenantId, 'RETURN_DEDUCTION', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: command.campaignId,
      campaignVersion: command.campaignVersion ?? null,
      ruleId: command.ruleId ?? null,
      ruleVersion: command.ruleVersion ?? null,
      sourceLineId: command.returnLineId,
      sourceRef: null,
      explanation: { original_line_id: command.originalLineId },
    });
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, -command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, budget, command.points, txn.postedAt);
    const lots = await loadOpenLots(trx, tenantId, command.membershipId);
    const plan = planConsumption(ownLineFirst(lots, command.originalLineId), command.points);
    await applyConsumption(trx, { tenantId, txnId: txn.txnId, plan });
    await this.postBalances(trx, tenantId, [
      { accountId: shopPoints, balance: -command.points, held: 0 },
      { accountId: budget, balance: command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, -command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  // ─── redeem / refund ─────────────────────────────────────────────────

  async redeem(trx: KyselyTx, command: {
    membershipId: string;
    redemptionId: string;
    points: number;
    /** The reward's provider code: the redeemed account is per provider. */
    provider: string;
    correlationId?: string;
  }): Promise<Txn> {
    pointsPositive(command.points);
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = redeemKey(command.redemptionId);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const redeemed = await this.resolveAccount(trx, tenantId, 'redeemed', command.provider);
    await this.lockAccounts(trx, tenantId, [shopPoints, redeemed]);
    // No available check here: the ACTIVE hold IS the reservation (spec
    // section 9 - HELD gated available at hold time, ISSUED converts it).
    // Checking balance-minus-held again would double-count this
    // redemption's own held points.
    const hold = await captureHold(trx, tenantId, command.redemptionId);
    if (hold.points !== command.points) {
      throw new RedeemMismatchError(hold.points, command.points);
    }
    const txn = await this.insertTxn(trx, tenantId, 'REDEEM', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: null,
      campaignVersion: null,
      ruleId: null,
      ruleVersion: null,
      sourceLineId: null,
      sourceRef: command.redemptionId,
      explanation: null,
    });
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, -command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, redeemed, command.points, txn.postedAt);
    const lots = await loadOpenLots(trx, tenantId, command.membershipId);
    const plan = planConsumption(oldestFirst(lots), command.points);
    await applyConsumption(trx, { tenantId, txnId: txn.txnId, plan });
    await this.postBalances(trx, tenantId, [
      { accountId: shopPoints, balance: -command.points, held: -command.points },
      { accountId: redeemed, balance: command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, -command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  async refund(trx: KyselyTx, command: {
    membershipId: string;
    redemptionId: string;
    correlationId?: string;
  }): Promise<Txn> {
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = refundKey(command.redemptionId);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    // REFUND reverses a POSTED REDEEM (spec section 9: a physical gift
    // cancelled while CREATED/ACCEPTED, or REJECTED/FAILED twice) - the
    // hold is CAPTURED by then and the e-voucher FAILED path never comes
    // here (it releases the hold with no ledger entry). Amount and the
    // redeemed account come from the REDEEM transaction's own postings:
    // the same redemption is refunded once, for exactly the points it
    // redeemed.
    const redeemTxn = await this.selectExistingTxn(trx, tenantId, redeemKey(command.redemptionId));
    if (!redeemTxn) {
      throw new RedeemNotFoundError(command.redemptionId);
    }
    const redeemPostings = await trx.executeQuery(
      sql`select account_id, points from ledger_posting
          where tenant_id = ${tenantId} and txn_id = ${redeemTxn.txnId} order by points`.compile(trx),
    );
    const rows = redeemPostings.rows as { account_id: string; points: string | number }[];
    const deducted = rows.find((row) => Number(row.points) < 0);
    const credited = rows.find((row) => Number(row.points) > 0);
    if (!deducted || !credited) {
      throw new RedeemNotFoundError(command.redemptionId);
    }
    const points = -Number(deducted.points);
    const redeemedAccountId = String(credited.account_id);
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    await this.lockAccounts(trx, tenantId, [shopPoints, redeemedAccountId]);
    const txn = await this.insertTxn(trx, tenantId, 'REFUND', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: null,
      campaignVersion: null,
      ruleId: null,
      ruleVersion: null,
      sourceLineId: null,
      sourceRef: command.redemptionId,
      explanation: null,
    });
    await this.insertPosting(trx, tenantId, txn.txnId, redeemedAccountId, -points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, points, txn.postedAt);
    await openLot(trx, {
      tenantId,
      membershipId: command.membershipId,
      sourceTxnId: txn.txnId,
      campaignId: null,
      sourceLineId: null,
      points,
      expiresOn: lotExpiryDate(new Date(txn.postedAt)),
    });
    await this.postBalances(trx, tenantId, [
      { accountId: redeemedAccountId, balance: -points, held: 0 },
      { accountId: shopPoints, balance: points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, points, command.correlationId ?? uuidv7());
    return txn;
  }

  // ─── expire ──────────────────────────────────────────────────────────

  async expire(trx: KyselyTx, command: {
    membershipId: string;
    /** The run's month as YYYY-MM; the run expires lots whose expires_on fell before this month. */
    runMonth: string;
    correlationId?: string;
  }): Promise<Txn | null> {
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = expireKey(command.membershipId, command.runMonth);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const expired = await this.resolveTenantAccount(trx, tenantId, 'expired');
    // Lock BEFORE the reads: the plan is sized from the candidates and the
    // ACTIVE-hold total, both mutable state a concurrent hold() can change
    // without touching point_lot.remaining. Sizing from unlocked reads
    // would let a run consume points that a hold pinned mid-flight - the
    // one account state every sibling method reads inside its lock window.
    await this.lockAccounts(trx, tenantId, [shopPoints, expired]);
    const candidates = (await loadOpenLots(trx, tenantId, command.membershipId))
      .filter((lot) => lot.expiresOn < `${command.runMonth}-01`);
    const heldResult = await trx.executeQuery(
      sql`select coalesce(sum(points), 0) as held from point_hold
          where tenant_id = ${tenantId} and membership_id = ${command.membershipId} and status = 'ACTIVE'`.compile(trx),
    );
    const held = Number((heldResult.rows[0] as { held: string | number }).held);
    const plan = planExpiry(oldestFirst(candidates), held);
    if (plan.entries.length === 0) {
      // Nothing to expire: no positive lots past expiry, or every
      // expirable point is held. EXPIRE writes nothing in that case.
      return null;
    }
    const points = plan.entries.reduce((sum, entry) => sum + entry.points, 0);
    const txn = await this.insertTxn(trx, tenantId, 'EXPIRE', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: null,
      campaignVersion: null,
      ruleId: null,
      ruleVersion: null,
      sourceLineId: null,
      sourceRef: null,
      explanation: { run_month: command.runMonth },
    });
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, -points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, expired, points, txn.postedAt);
    await applyConsumption(trx, { tenantId, txnId: txn.txnId, plan });
    await this.postBalances(trx, tenantId, [
      { accountId: shopPoints, balance: -points, held: 0 },
      { accountId: expired, balance: points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, -points, command.correlationId ?? uuidv7());
    return txn;
  }

  // ─── adjust ──────────────────────────────────────────────────────────

  async adjust(trx: KyselyTx, command: {
    membershipId: string;
    requestId: string;
    /** Positive adds points to the membership; negative deducts them. */
    points: number;
    reason: string;
    correlationId?: string;
  }): Promise<Txn> {
    if (!Number.isInteger(command.points) || command.points === 0) {
      throw Object.assign(new Error(`adjust points must be a nonzero integer, got ${command.points}`), apiError(422, 'RULE_INVALID'));
    }
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = adjustKey(command.requestId);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const adjustment = await this.resolveTenantAccount(trx, tenantId, 'adjustment');
    await this.lockAccounts(trx, tenantId, [shopPoints, adjustment]);
    const txn = await this.insertTxn(trx, tenantId, 'ADJUSTMENT', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: null,
      campaignVersion: null,
      ruleId: null,
      ruleVersion: null,
      sourceLineId: null,
      sourceRef: command.requestId,
      explanation: { reason: command.reason },
    });
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, adjustment, -command.points, txn.postedAt);
    if (command.points > 0) {
      await openLot(trx, {
        tenantId,
        membershipId: command.membershipId,
        sourceTxnId: txn.txnId,
        campaignId: null,
        sourceLineId: null,
        points: command.points,
        expiresOn: lotExpiryDate(new Date(txn.postedAt)),
      });
    } else {
      const lots = await loadOpenLots(trx, tenantId, command.membershipId);
      const plan = planConsumption(oldestFirst(lots), -command.points);
      await applyConsumption(trx, { tenantId, txnId: txn.txnId, plan });
    }
    await this.postBalances(trx, tenantId, [
      { accountId: shopPoints, balance: command.points, held: 0 },
      { accountId: adjustment, balance: -command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  // ─── fundBudget / openingBalance ─────────────────────────────────────

  async fundBudget(trx: KyselyTx, command: {
    campaignId: string;
    points: number;
    requestId: string;
    budgetVersion: number;
    correlationId?: string;
  }): Promise<Txn> {
    pointsPositive(command.points);
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = fundKey(command.campaignId, command.budgetVersion);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const issuer = await this.resolveTenantAccount(trx, tenantId, 'issuer');
    const budget = await this.resolveAccount(trx, tenantId, 'campaign_budget', command.campaignId);
    await this.lockAccounts(trx, tenantId, [issuer, budget]);
    const txn = await this.insertTxn(trx, tenantId, 'BUDGET_FUND', idempotencyKey, {
      membershipId: null,
      campaignId: command.campaignId,
      campaignVersion: null,
      ruleId: null,
      ruleVersion: null,
      sourceLineId: null,
      sourceRef: command.requestId,
      explanation: { budget_version: command.budgetVersion },
    });
    await this.insertPosting(trx, tenantId, txn.txnId, issuer, -command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, budget, command.points, txn.postedAt);
    await this.postBalances(trx, tenantId, [
      { accountId: issuer, balance: -command.points, held: 0 },
      { accountId: budget, balance: command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  async openingBalance(trx: KyselyTx, command: {
    membershipId: string;
    batchId: string;
    rowId: string;
    /** Positive carries points in; negative carries a negative balance. */
    points: number;
    /** The carried expiry date (yyyy-mm-dd) from the old system, for a positive carried balance. */
    expiresAt: string;
    correlationId?: string;
  }): Promise<Txn> {
    if (!Number.isInteger(command.points) || command.points === 0) {
      throw Object.assign(new Error(`opening balance points must be a nonzero integer, got ${command.points}`), apiError(422, 'RULE_INVALID'));
    }
    const tenantId = await this.trxTenant(trx);
    const idempotencyKey = openingBalanceKey(command.batchId, command.membershipId);
    const existing = await this.selectExistingTxn(trx, tenantId, idempotencyKey);
    if (existing) {
      return existing;
    }
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    const migration = await this.resolveTenantAccount(trx, tenantId, 'migration');
    await this.lockAccounts(trx, tenantId, [shopPoints, migration]);
    const txn = await this.insertTxn(trx, tenantId, 'OPENING_BALANCE', idempotencyKey, {
      membershipId: command.membershipId,
      campaignId: null,
      campaignVersion: null,
      ruleId: null,
      ruleVersion: null,
      sourceLineId: null,
      sourceRef: command.batchId,
      explanation: { row_id: command.rowId },
    });
    await this.insertPosting(trx, tenantId, txn.txnId, migration, -command.points, txn.postedAt);
    await this.insertPosting(trx, tenantId, txn.txnId, shopPoints, command.points, txn.postedAt);
    if (command.points > 0) {
      await openLot(trx, {
        tenantId,
        membershipId: command.membershipId,
        sourceTxnId: txn.txnId,
        campaignId: null,
        sourceLineId: null,
        points: command.points,
        expiresOn: command.expiresAt,
      });
    } else {
      const lots = await loadOpenLots(trx, tenantId, command.membershipId);
      const plan = planConsumption(oldestFirst(lots), -command.points);
      await applyConsumption(trx, { tenantId, txnId: txn.txnId, plan });
    }
    await this.postBalances(trx, tenantId, [
      { accountId: migration, balance: -command.points, held: 0 },
      { accountId: shopPoints, balance: command.points, held: 0 },
    ]);
    await this.publishPosted(trx, tenantId, txn, command.points, command.correlationId ?? uuidv7());
    return txn;
  }

  // ─── hold / releaseHold / balance read ───────────────────────────────

  async hold(trx: KyselyTx, command: {
    membershipId: string;
    redemptionId: string;
    points: number;
    correlationId?: string;
  }): Promise<HoldRow> {
    pointsPositive(command.points);
    const tenantId = await this.trxTenant(trx);
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', command.membershipId);
    await this.lockAccounts(trx, tenantId, [shopPoints]);
    const balance = await membershipBalance(trx, tenantId, command.membershipId);
    if (balance.available < command.points) {
      throw new BalanceInsufficientError(balance.available, command.points);
    }
    const { hold, created } = await createHold(trx, tenantId, command.membershipId, command.redemptionId, command.points);
    if (hold.points !== command.points) {
      throw new RedeemMismatchError(hold.points, command.points);
    }
    if (created) {
      await this.postBalances(trx, tenantId, [{ accountId: shopPoints, balance: 0, held: command.points }]);
    }
    return hold;
  }

  async releaseHold(trx: KyselyTx, command: { redemptionId: string }): Promise<void> {
    const tenantId = await this.trxTenant(trx);
    const hold = await releaseHoldRow(trx, tenantId, command.redemptionId);
    const shopPoints = await this.resolveAccount(trx, tenantId, 'shop_points', hold.membershipId);
    await this.postBalances(trx, tenantId, [{ accountId: shopPoints, balance: 0, held: -hold.points }]);
  }

  async getMembershipBalance(trx: KyselyTx, tenantId: string, membershipId: string): Promise<{ balance: number; held: number; available: number }> {
    return membershipBalance(trx, tenantId, membershipId);
  }

  /**
   * The tenant is a property of the open transaction (SET LOCAL in
   * withTenantTransaction), not a command field - every method derives it
   * once so a posting can never land under a different tenant than the
   * one the transaction is bound to.
   */
  private async trxTenant(trx: KyselyTx): Promise<string> {
    const result = await trx.executeQuery(
      sql`select current_setting('app.tenant_id', true) as tenant_id`.compile(trx),
    );
    const tenantId = (result.rows[0] as { tenant_id: string | null }).tenant_id;
    if (!tenantId) {
      throw new Error('the ledger posts only inside a tenant-bound transaction (withTenantTransaction)');
    }
    return tenantId;
  }
}
