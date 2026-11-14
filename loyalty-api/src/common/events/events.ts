/**
 * The seven domain events and their payload shapes. Event names are the
 * queue names; every queue is created at worker start. Every payload
 * carries tenantId and correlationId so a job's work inherits the tenant
 * (withTenantTransaction) and logs and traces stay joinable.
 */

export interface EventPayload {
  /** Tenant the event belongs to; becomes the job's app.tenant_id. */
  readonly tenantId: string;
  /** Correlation id carried from the request or the triggering job. */
  readonly correlationId: string;
}

export type LedgerPostingType =
  | 'EARN'
  | 'EARN_TOPUP'
  | 'RETURN_DEDUCTION'
  | 'REDEEM'
  | 'REFUND'
  | 'EXPIRE'
  | 'ADJUSTMENT'
  | 'BUDGET_FUND'
  | 'OPENING_BALANCE';

export interface LedgerPostedPayload extends EventPayload {
  readonly txnId: string;
  readonly type: LedgerPostingType;
  readonly membershipId: string | null;
  /** Signed points as posted; nonzero per ledger_posting's CHECK. */
  readonly points: number;
  readonly campaignId: string | null;
}

export interface BudgetThresholdReachedPayload extends EventPayload {
  readonly campaignId: string;
  /** The threshold crossed: 80 warns, 100 is BUDGET_EXHAUSTED. */
  readonly percent: 80 | 100;
  readonly used: number;
  readonly cap: number;
}

export interface RedemptionIssuedPayload extends EventPayload {
  readonly redemptionId: string;
  readonly membershipId: string;
  readonly rewardId: string;
}

export interface RedemptionPendingPayload extends EventPayload {
  readonly redemptionId: string;
  /** Retry attempt number; the partner timed out and points stay held. */
  readonly attempt: number;
}

export interface RedemptionFailedPayload extends EventPayload {
  readonly redemptionId: string;
  /** Partner confirmed failure; held points are refunded with the redeem. */
  readonly reason: string;
}

/** Line statuses as staged_line stores them after intake. */
export type LineStatus =
  | 'RECEIVED'
  | 'VALID'
  | 'INVALID'
  | 'UNMAPPED'
  | 'UNMAPPED_EXPIRED'
  | 'CONFLICT'
  | 'WAITING_FOR_ORIGINAL'
  | 'DROPPED';

export interface FileProcessedPayload extends EventPayload {
  readonly fileId: string;
  readonly distributorAccountId: string;
  /** Count of lines per status after processing; absent statuses had zero. */
  readonly lineCounts: Partial<Record<LineStatus, number>>;
}

export interface ReconciliationFailedPayload extends EventPayload {
  /** The reconciliation run date, ISO 8601 yyyy-mm-dd. */
  readonly runDate: string;
  /** Which daily check failed (spec section 10 lists the four checks). */
  readonly check: string;
  /** Signed difference the check found; reconciliation targets zero. */
  readonly difference: number;
  /** Sample row ids included in the alert for triage. */
  readonly sampleIds: readonly string[];
}

export const EVENT_NAMES = [
  'LedgerPosted',
  'BudgetThresholdReached',
  'RedemptionIssued',
  'RedemptionPending',
  'RedemptionFailed',
  'FileProcessed',
  'ReconciliationFailed',
] as const;

export type EventName = (typeof EVENT_NAMES)[number];

export interface EventPayloadByName {
  LedgerPosted: LedgerPostedPayload;
  BudgetThresholdReached: BudgetThresholdReachedPayload;
  RedemptionIssued: RedemptionIssuedPayload;
  RedemptionPending: RedemptionPendingPayload;
  RedemptionFailed: RedemptionFailedPayload;
  FileProcessed: FileProcessedPayload;
  ReconciliationFailed: ReconciliationFailedPayload;
}
