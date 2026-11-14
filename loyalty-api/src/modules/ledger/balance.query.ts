import { sql } from 'kysely';
import { KyselyTx } from '../../common/tenancy/tenant-context';

/**
 * The account_balance projection (spec section 4): updated in the same
 * transaction as the postings, by signed deltas, so it can be rebuilt
 * from the postings at any time (the daily reconciliation does exactly
 * that). Available points = balance - held.
 */

export interface BalanceDelta {
  readonly accountId: string;
  readonly balance: number;
  readonly held: number;
}

/**
 * Applies one account's signed balance and held deltas. A missing row is
 * created on the first posting (the projection appears with the first
 * posting, per plan 02-01); version bumps on every applied delta.
 *
 * Read-modify-write on absolutes, not INSERT ... ON CONFLICT: Postgres
 * evaluates CHECK constraints against the proposed (excluded) row before
 * the conflict path, so a proposed delta row with held -40 violates
 * held >= 0 even when the merged result is 0. Every caller holds the
 * ledger_account row lock (lockAccounts) before writing, so the
 * read-modify-write cannot interleave with another writer.
 */
export async function applyBalanceDelta(trx: KyselyTx, tenantId: string, delta: BalanceDelta): Promise<void> {
  const current = await trx.executeQuery(
    sql`select balance, held from account_balance where tenant_id = ${tenantId} and account_id = ${delta.accountId} for update`.compile(trx),
  );
  const row = current.rows[0] as { balance: string | number; held: string | number } | undefined;
  if (!row) {
    await trx.executeQuery(
      sql`insert into account_balance (tenant_id, account_id, balance, held)
          values (${tenantId}, ${delta.accountId}, ${delta.balance}, ${delta.held})`.compile(trx),
    );
    return;
  }
  await trx.executeQuery(
    sql`update account_balance
        set balance = ${Number(row.balance) + delta.balance},
            held = ${Number(row.held) + delta.held},
            version = version + 1
        where tenant_id = ${tenantId} and account_id = ${delta.accountId}`.compile(trx),
  );
}

/** Folds per-account deltas so each account gets one upsert per method call. */
export function foldDeltas(deltas: readonly BalanceDelta[]): BalanceDelta[] {
  const byAccount = new Map<string, BalanceDelta>();
  for (const delta of deltas) {
    const current = byAccount.get(delta.accountId);
    byAccount.set(delta.accountId, current
      ? { accountId: delta.accountId, balance: current.balance + delta.balance, held: current.held + delta.held }
      : delta);
  }
  return [...byAccount.values()];
}

export interface MembershipBalance {
  readonly balance: number;
  readonly held: number;
  readonly available: number;
}

/**
 * The membership's own view: balance, held and available of its
 * shop_points account. A membership that never earned reads zeros (the
 * projection row appears with the first posting).
 */
export async function membershipBalance(trx: KyselyTx, tenantId: string, membershipId: string): Promise<MembershipBalance> {
  const result = await trx.executeQuery(
    sql`select coalesce(ab.balance, 0) as balance, coalesce(ab.held, 0) as held
        from ledger_account la
        left join account_balance ab on ab.tenant_id = la.tenant_id and ab.account_id = la.account_id
        where la.tenant_id = ${tenantId} and la.account_type = 'shop_points' and la.owner_ref = ${membershipId}`.compile(trx),
  );
  const row = result.rows[0] as { balance: string | number; held: string | number } | undefined;
  const balance = Number(row?.balance ?? 0);
  const held = Number(row?.held ?? 0);
  return { balance, held, available: balance - held };
}
