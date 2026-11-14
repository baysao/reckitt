/**
 * The nine idempotency key formats, verbatim from spec section 4. Every
 * ledger transaction carries one in ledger_transaction.idempotency_key
 * under UNIQUE (tenant_id, idempotency_key); a repeated call with the same
 * key returns the original transaction instead of raising.
 *
 * What the keys deliberately leave out (spec section 4): the rule ID and
 * rule version live on the transaction row, not in the key, so editing a
 * rule and re-running a file cannot earn the same line twice.
 */

export function earnKey(
  distributor: string,
  invoiceSeries: string,
  invoiceNo: string,
  line: string,
  campaignId: string,
): string {
  return `earn:${distributor}:${invoiceSeries}:${invoiceNo}:${line}:${campaignId}`;
}

export function earnTopupKey(earnKeyValue: string, budgetVersion: number): string {
  return `topup:${earnKeyValue}:${budgetVersion}`;
}

export function returnDeductionKey(
  distributor: string,
  returnSeries: string,
  returnNo: string,
  line: string,
  campaignId: string,
): string {
  return `return:${distributor}:${returnSeries}:${returnNo}:${line}:${campaignId}`;
}

export function redeemKey(redemptionId: string): string {
  return `redeem:${redemptionId}`;
}

export function refundKey(redemptionId: string): string {
  return `refund:${redemptionId}`;
}

export function expireKey(membershipId: string, expiryPeriod: string): string {
  return `expire:${membershipId}:${expiryPeriod}`;
}

export function adjustKey(adjustmentRequestId: string): string {
  return `adjust:${adjustmentRequestId}`;
}

export function fundKey(campaignId: string, budgetVersion: number): string {
  return `fund:${campaignId}:${budgetVersion}`;
}

export function openingBalanceKey(migrationBatchId: string, membershipId: string): string {
  return `opening:${migrationBatchId}:${membershipId}`;
}
