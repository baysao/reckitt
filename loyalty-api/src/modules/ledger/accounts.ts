import { sql } from 'kysely';
import { KyselyTx, uuidv7 } from '../../common/tenancy/tenant-context';

/**
 * Ledger account provisioning (schema.md "Account provisioning", S9-14).
 * A schema migration cannot create accounts for tenants that do not exist
 * yet, so every account is created by a service in the SAME transaction as
 * the event that needs it: each helper here takes the caller's open
 * transaction and never opens its own.
 *
 * Idempotency lives in the database, not here: ledger_account carries
 * UNIQUE (tenant_id, account_type, owner_ref) and the insert is ON
 * CONFLICT DO NOTHING, so a repeated provisioning call (a seed rerun, a
 * retried request) inserts nothing and changes nothing.
 */

export type LedgerAccountType =
  | 'campaign_budget'
  | 'shop_points'
  | 'redeemed'
  | 'expired'
  | 'adjustment'
  | 'issuer'
  | 'migration';

export interface EnsureAccountCommand {
  readonly tenantId: string;
  readonly accountType: LedgerAccountType;
  /** campaign_id, membership_id, provider code, or 'tenant'. */
  readonly ownerRef: string;
}

/**
 * Inserts one ledger_account row if it does not exist yet. The account id
 * is app-supplied UUIDv7 (the kernel convention); on conflict the existing
 * row stays untouched and no new id is persisted.
 */
export async function ensureAccount(trx: KyselyTx, command: EnsureAccountCommand): Promise<void> {
  await trx.executeQuery(
    sql`insert into ledger_account (tenant_id, account_id, account_type, owner_ref)
        values (${command.tenantId}, ${uuidv7()}, ${command.accountType}, ${command.ownerRef})
        on conflict (tenant_id, account_type, owner_ref) do nothing`.compile(trx),
  );
}

/** The four accounts every tenant owns as a whole (owner_ref 'tenant'). */
const TENANT_OWNED_ACCOUNT_TYPES = ['issuer', 'expired', 'adjustment', 'migration'] as const;

/** createTenant: issuer, expired, adjustment and migration with owner_ref 'tenant'. */
export async function forTenant(trx: KyselyTx, tenantId: string): Promise<void> {
  for (const accountType of TENANT_OWNED_ACCOUNT_TYPES) {
    await ensureAccount(trx, { tenantId, accountType, ownerRef: 'tenant' });
  }
}

/** Membership creation: the shop's own points account. */
export async function forMembership(trx: KyselyTx, tenantId: string, membershipId: string): Promise<void> {
  await ensureAccount(trx, { tenantId, accountType: 'shop_points', ownerRef: membershipId });
}

/** A reward provider is switched on in tenant settings: one account per provider code. */
export async function forProvider(trx: KyselyTx, tenantId: string, provider: string): Promise<void> {
  await ensureAccount(trx, { tenantId, accountType: 'redeemed', ownerRef: provider });
}

/**
 * The first approval of a campaign version provisions campaign_budget
 * (schema.md account provisioning). The campaigns module and migration
 * 0004 arrive in phase 3, so the seam is named here and refuses to fake
 * the insert until then (plan 02-01 boundaries: no fake campaign
 * provisioning).
 */
export async function forCampaign(_trx: KyselyTx, _tenantId: string, _campaignId: string): Promise<never> {
  void _trx;
  void _tenantId;
  void _campaignId;
  throw new Error(
    'forCampaign is the phase 3 seam: campaign_budget provisioning is wired by campaigns.service.approveVersion once migration 0004 lands',
  );
}
