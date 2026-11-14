// Seed the phase 1 demo data (plan 01-04 Task 2). Run from loyalty-api with the
// compose stack up and migration 0002 applied:
//
//   node --env-file=.env ./node_modules/tsx/dist/cli.mjs scripts/seed.ts
//
// The script writes through the API-style service paths: the tenancy console
// service, the staff service and the membership import service. The services
// are constructed directly instead of booting the Nest graph because tsx's
// esbuild transform does not emit decorator metadata, and Nest's DI needs it
// at boot; the boot smoke covers the compiled graph instead. Idempotent: every
// step is check-then-create, so re-running converges instead of duplicating.
// Where no service exists yet the seed inserts the minimum rows directly with
// a comment saying why. It prints the demo commands a person runs to show
// tenant A cannot read tenant B.
import { CompiledQuery, Kysely, PostgresDialect, sql } from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';
import { ColumnCryptoKeys, hmacBlindIndex, loadColumnCryptoKeys, normalisePhone } from '../src/common/crypto/column-crypto';
import { createPlatformPool, KyselyDatabase, KyselyTx, uuidv7, withTenantTransaction } from '../src/common/tenancy/tenant-context';
import { CodeExistsError, TenancyService, TenantRow } from '../src/modules/tenancy/tenancy.service';
import { TenantSettingsService } from '../src/modules/tenancy/tenant-settings.service';
import { StaffService } from '../src/modules/identity/staff.service';
import { MembershipImportService } from '../src/modules/master-data/imports/membership-import.service';
import { assertAccentPasses } from '../src/modules/tenancy/tenant-settings.service';
import { signAccessToken } from '../src/common/auth/tokens';
import { resolveJwtSecret } from '../src/modules/shared/api-boundary';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectOneRow(trx: KyselyTx, query: CompiledQuery): Promise<RawRow | undefined> {
  const result = await trx.executeQuery(query);
  return result.rows[0] as RawRow | undefined;
}

/** Reads DATABASE_URL and builds the application pool (the same factory the CommonModule uses). */
function appPoolFromEnv(env: Record<string, string | undefined>): KyselyDatabase {
  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is missing: the seed cannot reach the application database without it');
  }
  return new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: url }) }) });
}

/** The ConfigService surface the services touch, backed by process.env (--env-file=.env fills it). */
const envConfig = { get: (key: string) => process.env[key] } as unknown as {
  get(key: string): string | undefined;
};

/** Creates the tenant through the platform console, or finds the existing one by code. */
async function ensureTenant(tenancy: TenancyService, command: { name: string; code: string; accent: string; admin_email: string }): Promise<TenantRow> {
  try {
    await tenancy.createTenant('seed', command);
  } catch (error) {
    if (!(error instanceof CodeExistsError)) {
      throw error;
    }
  }
  const tenants = await tenancy.listTenants();
  const found = tenants.find((tenant) => tenant.code === command.code);
  if (!found) {
    throw new Error(`seed could not resolve tenant code ${command.code}`);
  }
  return found;
}

/** Creates the staff user through the staff service, or finds the existing one by email. */
async function ensureStaffUser(staff: StaffService, tenantId: string, actorId: string, command: { email: string; name: string; roles: string[] }): Promise<{ staff_user_id: string }> {
  const users = await staff.listUsers(tenantId);
  const existing = users.find((user) => user.email === command.email);
  if (existing) {
    return { staff_user_id: existing.staff_user_id };
  }
  const created = await staff.createUser(tenantId, actorId, command);
  return { staff_user_id: created.staff_user_id };
}

/** The tenant's Super Admin (createTenant invited one; the audit actor and demo tokens use it). */
async function superAdminOf(staff: StaffService, tenantId: string): Promise<{ staff_user_id: string }> {
  const users = await staff.listUsers(tenantId);
  const admin = users.find((user) => user.roles.includes('SUPER_ADMIN'));
  if (!admin) {
    throw new Error(`seed could not resolve a Super Admin for tenant ${tenantId}`);
  }
  return { staff_user_id: admin.staff_user_id };
}

/** Read-only: the membership id the demo phone holds in this tenant, if any. */
async function readMembershipId(db: KyselyDatabase, tenantId: string, phoneHmac: Buffer): Promise<string | undefined> {
  return withTenantTransaction(db, tenantId, async (trx) => {
    const row = await selectOneRow(
      trx,
      sql`select m.membership_id from shop_membership m
          join shop_identity i on i.shop_identity_id = m.shop_identity_id
          where m.tenant_id = ${tenantId} and i.phone_hmac = ${phoneHmac}`.compile(trx),
    );
    return row ? (row.membership_id as string) : undefined;
  });
}

/* ------------------------------------------------------------------ */
/* The seed                                                            */
/* ------------------------------------------------------------------ */

const TENANT_A = { name: 'Mia Beauty', code: 'mia-beauty', accent: '#b8336a', admin_email: 'admin@mia-beauty.example' };
const TENANT_B = { name: 'Care Compass', code: 'care-compass', accent: '#155e75', admin_email: 'admin@care-compass.example' };
const DEMO_PHONE = '+84901234567';

async function main(): Promise<void> {
  // The contrast gate refuses to seed a brand whose accent fails any pair.
  assertAccentPasses(TENANT_A.accent);
  assertAccentPasses(TENANT_B.accent);

  const env = process.env as Record<string, string | undefined>;
  const db = appPoolFromEnv(env);
  const platformDb = createPlatformPool(env);
  const keys: ColumnCryptoKeys = loadColumnCryptoKeys(env);
  const settings = new TenantSettingsService(db);
  const tenancy = new TenancyService(db, platformDb, keys);
  // The login stores (Redis lockout, mfa session) are unused by the seed's
  // user-creation path; stubs keep the constructor honest without Redis.
  const staff = new StaffService(db, platformDb, keys, envConfig as never, settings, {
    lockout: { incr: async () => 1, reset: async () => undefined },
    mfa: { put: async () => undefined, get: async () => null, delete: async () => undefined },
  });
  const imports = new MembershipImportService(db, keys);

  try {
    const tenantA = await ensureTenant(tenancy, TENANT_A);
    const tenantB = await ensureTenant(tenancy, TENANT_B);

    // Maker and checker per tenant; the Super Admin each tenant creation
    // invited is both the audit actor and the demo token's subject.
    const adminA = await superAdminOf(staff, tenantA.tenant_id);
    const adminB = await superAdminOf(staff, tenantB.tenant_id);
    await ensureStaffUser(staff, tenantA.tenant_id, adminA.staff_user_id, {
      email: 'maker@mia-beauty.example', name: 'Mia Maker', roles: ['TM_MAKER'],
    });
    await ensureStaffUser(staff, tenantA.tenant_id, adminA.staff_user_id, {
      email: 'checker@mia-beauty.example', name: 'Mia Checker', roles: ['TM_CHECKER'],
    });
    await ensureStaffUser(staff, tenantB.tenant_id, adminB.staff_user_id, {
      email: 'maker@care-compass.example', name: 'Care Maker', roles: ['TM_MAKER'],
    });
    await ensureStaffUser(staff, tenantB.tenant_id, adminB.staff_user_id, {
      email: 'checker@care-compass.example', name: 'Care Checker', roles: ['TM_CHECKER'],
    });

    // One shop phone, memberships in BOTH tenants. The membership import
    // service is the API-style path (it creates the encrypted shop_identity
    // when the phone is new). The LINK consent rows land directly: the
    // link/confirm routes need a live SMS one-time code the operator cannot
    // read (the SMS or ZNS delivery adapter is a later-phase seam), and
    // consent has no service of its own yet. Ledger balances have no rows
    // here at all: the ledger arrives with migration 0003 (phase 2).
    const phoneHmac = hmacBlindIndex(normalisePhone(DEMO_PHONE), keys.hmacKey, keys.keyVersion);
    const seedCsv = Buffer.from(`shop_name,phone,channel,outlet_type\nCua Hang Minh,${DEMO_PHONE},GT,SHOP\n`, 'utf8');

    const membershipIds: { tenant: TenantRow; membership_id: string }[] = [];
    for (const [tenant, admin] of [[tenantA, adminA], [tenantB, adminB]] as const) {
      let membershipId = await readMembershipId(db, tenant.tenant_id, phoneHmac);
      if (!membershipId) {
        await imports.startImport(tenant.tenant_id, admin.staff_user_id, {
          originalname: 'seed-shops.csv',
          mimetype: 'text/csv',
          buffer: seedCsv,
        });
        membershipId = await readMembershipId(db, tenant.tenant_id, phoneHmac);
        if (!membershipId) {
          throw new Error(`seed import did not produce a membership for tenant ${tenant.code}`);
        }
      }
      await withTenantTransaction(db, tenant.tenant_id, async (trx) => {
        const consent = await selectOneRow(
          trx,
          sql`select consent_id from consent_record where tenant_id = ${tenant.tenant_id} and membership_id = ${membershipId} and purpose = 'LINK'`.compile(trx),
        );
        if (!consent) {
          await trx.executeQuery(
            sql`insert into consent_record (tenant_id, consent_id, membership_id, purpose, terms_version, granted)
                values (${tenant.tenant_id}, ${uuidv7()}, ${membershipId}, 'LINK', 'v1', true)`.compile(trx),
          );
        }
      });
      membershipIds.push({ tenant, membership_id: membershipId });
    }

    // The demo tokens: a real login needs the TOTP second factor and the
    // admin app does not exist yet, so the seed mints a 15 minute staff
    // access token per tenant and prints the curl commands a person runs.
    const jwtSecret = resolveJwtSecret(envConfig as never);
    const port = Number(env.PORT) || 3000;
    const tokenA = await signAccessToken(
      { kind: 'staff', staffUserId: adminA.staff_user_id, tenantId: tenantA.tenant_id, roles: ['SUPER_ADMIN'] },
      jwtSecret,
    );
    const tokenB = await signAccessToken(
      { kind: 'staff', staffUserId: adminB.staff_user_id, tenantId: tenantB.tenant_id, roles: ['SUPER_ADMIN'] },
      jwtSecret,
    );
    const membershipA = membershipIds.find((entry) => entry.tenant.code === TENANT_A.code)?.membership_id ?? '<tenant A membership id>';
    const membershipB = membershipIds.find((entry) => entry.tenant.code === TENANT_B.code)?.membership_id ?? '<tenant B membership id>';

    console.log('Seed converged. Demo state:');
    console.log(`  tenant A  ${TENANT_A.name}  code=${TENANT_A.code}  accent=${TENANT_A.accent}`);
    console.log(`  tenant B  ${TENANT_B.name}  code=${TENANT_B.code}  accent=${TENANT_B.accent}`);
    console.log(`  shop      Cua Hang Minh  phone=${DEMO_PHONE}`);
    console.log(`            membership A=${membershipA}`);
    console.log(`            membership B=${membershipB}`);
    console.log('  staff     maker@<code>.example and checker@<code>.example per tenant (TM_MAKER, TM_CHECKER)');
    console.log('');
    console.log('Demo commands (tenant A cannot read tenant B):');
    console.log("  # 1. Tenant A lists its shops: only tenant A's membership appears.");
    console.log(`  curl -s http://localhost:${port}/v1/shops -H "Authorization: Bearer ${tokenA}"`);
    console.log('');
    console.log("  # 2. Tenant A patches tenant B's membership: 404 NOT_FOUND envelope.");
    console.log(`  curl -s -X PATCH http://localhost:${port}/v1/shops/${membershipB} -H "Authorization: Bearer ${tokenA}" -H "Content-Type: application/json" -d '{"status":"BLOCKED"}'`);
    console.log('');
    console.log("  # 3. Tenant B lists its shops: only tenant B's membership appears.");
    console.log(`  curl -s http://localhost:${port}/v1/shops -H "Authorization: Bearer ${tokenB}"`);
    console.log('');
    console.log('  Tokens last 15 minutes; re-run the seed to mint fresh ones.');
  } finally {
    await db.destroy();
    await platformDb.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
