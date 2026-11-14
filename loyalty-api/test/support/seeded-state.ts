import { sql } from 'kysely';
import { DEMO_PHONE, TENANT_A, TENANT_B } from '../../scripts/seed';
import { withTenantTransaction } from '../../src/common/tenancy/tenant-context';
import { E2EApp, membershipByPhone } from './e2e-app';

/**
 * Resolves the ids behind the seed's two demo tenants (scripts/seed.ts,
 * applied by test/global-setup.ts before any suite runs). Every fixture
 * read here is read-only: the tenant row on the platform pool (platform
 * table), staff and memberships through the tenant-scoped app pool, the
 * same granted path the services use (staff_user is granted to the app
 * role, not to platform_ops).
 */

export interface SeededTenant {
  readonly tenantId: string;
  readonly code: string;
  readonly accent: string;
  readonly adminId: string;
  readonly makerId: string;
  readonly checkerId: string;
  readonly membershipId: string;
  readonly shopIdentityId: string;
}

export interface SeededState {
  readonly A: SeededTenant;
  readonly B: SeededTenant;
  readonly phone: string;
}

async function staffIdByEmail(ctx: E2EApp, tenantId: string, email: string): Promise<string> {
  return withTenantTransaction(ctx.db, tenantId, async (trx) => {
    const result = await trx.executeQuery(
      sql`select u.staff_user_id from staff_user u
          join staff_role sr on sr.staff_user_id = u.staff_user_id and sr.tenant_id = ${tenantId}
          where u.email = ${email}
          limit 1`.compile(trx),
    );
    const row = result.rows[0] as { staff_user_id?: string } | undefined;
    if (!row?.staff_user_id) {
      throw new Error(`seeded staff user ${email} not found: run the seed (pnpm seed) first`);
    }
    return row.staff_user_id;
  });
}

async function tenantIdByCode(ctx: E2EApp, code: string): Promise<string> {
  const result = await ctx.platformDb.executeQuery(
    sql`select tenant_id from tenant where code = ${code}`.compile(ctx.platformDb),
  );
  const row = result.rows[0] as { tenant_id?: string } | undefined;
  if (!row?.tenant_id) {
    throw new Error(`seeded tenant ${code} not found: run the seed (pnpm seed) first`);
  }
  return row.tenant_id;
}

async function seededTenant(ctx: E2EApp, definition: { code: string; accent: string }): Promise<SeededTenant> {
  const tenantId = await tenantIdByCode(ctx, definition.code);
  const [adminId, makerId, checkerId, membership] = await Promise.all([
    staffIdByEmail(ctx, tenantId, `admin@${definition.code}.example`),
    staffIdByEmail(ctx, tenantId, `maker@${definition.code}.example`),
    staffIdByEmail(ctx, tenantId, `checker@${definition.code}.example`),
    membershipByPhone(ctx, tenantId, DEMO_PHONE),
  ]);
  if (!membership) {
    throw new Error(`seeded membership for ${definition.code} not found: run the seed (pnpm seed) first`);
  }
  return {
    tenantId,
    code: definition.code,
    accent: definition.accent,
    adminId,
    makerId,
    checkerId,
    membershipId: membership.membership_id,
    shopIdentityId: membership.shop_identity_id,
  };
}

export async function seededState(ctx: E2EApp): Promise<SeededState> {
  const [A, B] = await Promise.all([seededTenant(ctx, TENANT_A), seededTenant(ctx, TENANT_B)]);
  return { A, B, phone: DEMO_PHONE };
}
