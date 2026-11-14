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
//
// runSeed() is also the vitest globalSetup entry (test/global-setup.ts): the
// e2e suites boot the real Nest graph against the seeded tenants, so every
// vitest invocation seeds first and the CLI entry below stays the demo path.
import { CompiledQuery, Kysely, PostgresDialect, sql } from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';
import { ColumnCryptoKeys, hmacBlindIndex, loadColumnCryptoKeys, normalisePhone } from '../src/common/crypto/column-crypto';
import { createEventPublisher } from '../src/common/events/publish';
import { createPlatformPool, KyselyDatabase, KyselyTx, uuidv7, withTenantTransaction } from '../src/common/tenancy/tenant-context';
import { CodeExistsError, TenancyService, TenantRow } from '../src/modules/tenancy/tenancy.service';
import { DEFAULT_TENANT_SETTINGS, TenantSettingsService, assertAccentPasses } from '../src/modules/tenancy/tenant-settings.service';
import { StaffService } from '../src/modules/identity/staff.service';
import { MembershipImportService } from '../src/modules/master-data/imports/membership-import.service';
import { CampaignsService } from '../src/modules/campaigns/campaigns.service';
import { SimulationService } from '../src/modules/campaigns/simulation.service';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { ensureAccount, forMembership, forProvider, forTenant } from '../src/modules/ledger/accounts';
import { redeemKey } from '../src/modules/ledger/idempotency-keys';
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

/** Read-only: the membership and identity ids the demo phone holds in this tenant, if any. */
async function readMembership(db: KyselyDatabase, tenantId: string, phoneHmac: Buffer): Promise<{ membership_id: string; shop_identity_id: string } | undefined> {
  return withTenantTransaction(db, tenantId, async (trx) => {
    // ORDER BY: several memberships can share the demo phone across test
    // runs; a deterministic pick keeps the ledger demo's account reads
    // stable (the demo's idempotency keys converge on whichever membership
    // the first run picked).
    const row = await selectOneRow(
      trx,
      sql`select m.membership_id, m.shop_identity_id from shop_membership m
          join shop_identity i on i.shop_identity_id = m.shop_identity_id
          where m.tenant_id = ${tenantId} and i.phone_hmac = ${phoneHmac}
          order by m.membership_id limit 1`.compile(trx),
    );
    return row ? { membership_id: row.membership_id as string, shop_identity_id: row.shop_identity_id as string } : undefined;
  });
}

/* ------------------------------------------------------------------ */
/* The seed                                                            */
/* ------------------------------------------------------------------ */

/** The demo fixtures; the e2e suites read them through test/support/seeded-state.ts. */
export const TENANT_A = { name: 'Mia Beauty', code: 'mia-beauty', accent: '#b8336a', admin_email: 'admin@mia-beauty.example' };
export const TENANT_B = { name: 'Care Compass', code: 'care-compass', accent: '#155e75', admin_email: 'admin@care-compass.example' };
export const DEMO_PHONE = '+84901234567';

/**
 * The demo campaign and redemption: fixed ids so every seed run converges
 * on the same ledger postings (the idempotency keys below derive from
 * them). Campaigns arrive in phase 3, so the campaign_budget account is
 * provisioned directly - the seed is the event that needs it.
 */
export const DEMO_CAMPAIGN_ID = '01900000-0000-7000-8000-00000000d001';
const DEMO_REDEMPTION_ID = '01900000-0000-7000-8000-00000000d002';
const DEMO_PROVIDER = 'gotit';

/** The step 2 demo result: rebuilt balances equal the stored projection. */
export interface LedgerDemoResult {
  readonly earnTxnId: string;
  readonly redeemTxnId: string | null;
  readonly expireTxnId: string | null;
  readonly runMonth: string;
  readonly stored: number;
  readonly rebuilt: number;
}

/** The seeded state the demo print and the e2e suites both consume. */
export interface SeedResult {
  readonly tenantA: { readonly tenant_id: string; readonly code: string; readonly display_name: string };
  readonly tenantB: { readonly tenant_id: string; readonly code: string; readonly display_name: string };
  readonly phone: string;
  readonly shop_identity_id: string;
  readonly membershipA: string;
  readonly membershipB: string;
  readonly adminA: string;
  readonly adminB: string;
  readonly makerA: string;
  readonly checkerA: string;
  readonly makerB: string;
  readonly checkerB: string;
  readonly tokenA: string;
  readonly tokenB: string;
  readonly port: number;
  readonly demo: LedgerDemoResult;
  readonly campaignSimulation: { readonly points_total: number; readonly budget_used_pct: number };
}

/**
 * The build-order step 2 demo (plan 02-03): one EARN, one REDEEM (with its
 * hold) and one EXPIRE through the real ledger service for the seeded
 * membership, then the shop_points account's stored projection compared
 * with the balance rebuilt from postings. Fixed keys make the whole
 * sequence converge: re-running the seed re-reads the same transactions
 * instead of posting again.
 */
async function runLedgerDemo(db: KyselyDatabase, ledger: LedgerService, tenantId: string, membershipId: string): Promise<LedgerDemoResult> {
  return withTenantTransaction(db, tenantId, async (trx) => {
    const earnTxn = await ledger.earn(trx, {
      membershipId, campaignId: DEMO_CAMPAIGN_ID, lineId: uuidv7(), points: 500,
      explanation: { demo: 'seed' },
      distributor: 'SEED', invoiceSeries: 'DEMO', invoiceNo: '0000001', line: '1',
    });
    const existingRedeem = await selectOneRow(
      trx,
      sql`select txn_id from ledger_transaction where tenant_id = ${tenantId} and idempotency_key = ${redeemKey(DEMO_REDEMPTION_ID)}`.compile(trx),
    );
    let redeemTxnId: string | null = existingRedeem ? String(existingRedeem.txn_id) : null;
    if (!redeemTxnId) {
      await ledger.hold(trx, { membershipId, redemptionId: DEMO_REDEMPTION_ID, points: 200 });
      const redeemTxn = await ledger.redeem(trx, { membershipId, redemptionId: DEMO_REDEMPTION_ID, points: 200, provider: DEMO_PROVIDER });
      redeemTxnId = redeemTxn.txnId;
    }
    const now = new Date();
    const runMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const expireTxn = await ledger.expire(trx, { membershipId, runMonth });
    const accountRow = await selectOneRow(
      trx,
      sql`select account_id from ledger_account where tenant_id = ${tenantId} and account_type = 'shop_points' and owner_ref = ${membershipId}`.compile(trx),
    );
    if (!accountRow) {
      throw new Error(`seed demo: no shop_points account for membership ${membershipId}`);
    }
    const accountId = accountRow.account_id as string;
    const storedRow = await selectOneRow(
      trx,
      sql`select balance from account_balance where tenant_id = ${tenantId} and account_id = ${accountId}`.compile(trx),
    );
    const rebuiltRow = await selectOneRow(
      trx,
      sql`select coalesce(sum(points), 0) as rebuilt from ledger_posting where tenant_id = ${tenantId} and account_id = ${accountId}`.compile(trx),
    );
    return {
      earnTxnId: earnTxn.txnId,
      redeemTxnId,
      expireTxnId: expireTxn ? expireTxn.txnId : null,
      runMonth,
      stored: Number(storedRow?.balance ?? 0),
      rebuilt: Number((rebuiltRow?.rebuilt as string | number) ?? 0),
    };
  });
}


/**
 * The step 3 demo's campaign: converged by name (the seed's check-then-
 * create rule), submitted and approved through the service hooks so the
 * budget funds through the real ledger path.
 */
async function ensureDemoCampaign(db: KyselyDatabase, campaigns: CampaignsService, tenantId: string, adminId: string): Promise<{ campaign_id: string }> {
  const existing = await db.executeQuery(
    sql`select c.campaign_id from campaign c where c.tenant_id = ${tenantId} and c.name = 'Demo Campaign' limit 1`.compile(db),
  );
  const found = existing.rows[0] as { campaign_id: string } | undefined;
  if (found) {
    return { campaign_id: found.campaign_id };
  }
  const created = await campaigns.createCampaign(tenantId, adminId, {
    name: 'Demo Campaign',
    period: { starts_on: '2026-01-01', ends_on: '2027-12-31' },
    scope: {},
    rules: [
      { kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 },
      { kind: 'TIER_MULTIPLIER', multipliers: { THANH_VIEN: 1.0, BAC: 1.1, VANG: 1.2, KIM_CUONG: 1.5 } },
    ],
    stacking: false,
    budget: 100000,
  });
  const submitted = await campaigns.submitVersion(tenantId, adminId, created.campaign_id, undefined);
  await campaigns.applyApprovedChange(tenantId, adminId, submitted.approval_id, {
    kind: 'CAMPAIGN_VERSION', campaign_id: created.campaign_id, version: created.version,
  });
  return { campaign_id: created.campaign_id };
}

/** Seeds the demo data and returns it; idempotent, safe to call repeatedly. */
export async function runSeed(): Promise<SeedResult> {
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
  const seedPublisher = createEventPublisher({ send: async () => 'seed-job' });
  const seedLedger = new LedgerService(seedPublisher);
  const campaigns = new CampaignsService(db, seedLedger, seedPublisher);
  const staff = new StaffService(db, platformDb, keys, envConfig as never, settings, campaigns, {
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
    const makerA = await ensureStaffUser(staff, tenantA.tenant_id, adminA.staff_user_id, {
      email: 'maker@mia-beauty.example', name: 'Mia Maker', roles: ['TM_MAKER'],
    });
    const checkerA = await ensureStaffUser(staff, tenantA.tenant_id, adminA.staff_user_id, {
      email: 'checker@mia-beauty.example', name: 'Mia Checker', roles: ['TM_CHECKER'],
    });
    const makerB = await ensureStaffUser(staff, tenantB.tenant_id, adminB.staff_user_id, {
      email: 'maker@care-compass.example', name: 'Care Maker', roles: ['TM_MAKER'],
    });
    const checkerB = await ensureStaffUser(staff, tenantB.tenant_id, adminB.staff_user_id, {
      email: 'checker@care-compass.example', name: 'Care Checker', roles: ['TM_CHECKER'],
    });

    // One shop phone, memberships in BOTH tenants. The membership import
    // service is the API-style path (it creates the encrypted shop_identity
    // when the phone is new). The LINK consent rows land directly: the
    // link/confirm routes need a live SMS one-time code the operator cannot
    // read (the SMS or ZNS delivery adapter is a later-phase seam), and
    // consent has no service of its own yet. The ledger accounts for these
    // memberships converge in the block below (plan 02-03).
    const phoneHmac = hmacBlindIndex(normalisePhone(DEMO_PHONE), keys.hmacKey, keys.keyVersion);
    const seedCsv = Buffer.from(`shop_name,phone,channel,outlet_type\nCua Hang Minh,${DEMO_PHONE},GT,SHOP\n`, 'utf8');

    const memberships: { tenant: TenantRow; membership_id: string; shop_identity_id: string }[] = [];
    for (const [tenant, admin] of [[tenantA, adminA], [tenantB, adminB]] as const) {
      let membership = await readMembership(db, tenant.tenant_id, phoneHmac);
      if (!membership) {
        await imports.startImport(tenant.tenant_id, admin.staff_user_id, {
          originalname: 'seed-shops.csv',
          mimetype: 'text/csv',
          buffer: seedCsv,
        });
        membership = await readMembership(db, tenant.tenant_id, phoneHmac);
        if (!membership) {
          throw new Error(`seed import did not produce a membership for tenant ${tenant.code}`);
        }
      }
      await withTenantTransaction(db, tenant.tenant_id, async (trx) => {
        const consent = await selectOneRow(
          trx,
          sql`select consent_id from consent_record where tenant_id = ${tenant.tenant_id} and membership_id = ${membership.membership_id} and purpose = 'LINK'`.compile(trx),
        );
        if (!consent) {
          await trx.executeQuery(
            sql`insert into consent_record (tenant_id, consent_id, membership_id, purpose, terms_version, granted)
                values (${tenant.tenant_id}, ${uuidv7()}, ${membership.membership_id}, 'LINK', 'v1', true)`.compile(trx),
          );
        }
      });
      memberships.push({ tenant, membership_id: membership.membership_id, shop_identity_id: membership.shop_identity_id });
    }

    // Ledger convergence and the step 2 demo (plan 02-03). Tenants seeded
    // before migration 0003 existed get their accounts here - createTenant
    // now provisions, but only when it creates the tenant. The demo
    // campaign and provider accounts are provisioned directly: campaigns
    // (phase 3) and the partner console have no service path yet, and the
    // seed is the event that needs them. The five policy columns converge
    // to the section 6 defaults: the e2e suites approve +1 settings
    // changes per run, and a value that crests its POLICY_RANGES cap
    // rejects every later submission (observed: daily_redemption_limit
    // crossed its max of 20 and five suites went red).
    const ledger = new LedgerService(createEventPublisher({ send: async () => 'seed-job' }));
    for (const entry of memberships) {
      await withTenantTransaction(db, entry.tenant.tenant_id, async (trx) => {
        await forTenant(trx, entry.tenant.tenant_id);
        await forMembership(trx, entry.tenant.tenant_id, entry.membership_id);
        await ensureAccount(trx, { tenantId: entry.tenant.tenant_id, accountType: 'campaign_budget', ownerRef: DEMO_CAMPAIGN_ID });
        await forProvider(trx, entry.tenant.tenant_id, DEMO_PROVIDER);
      });
      await withTenantTransaction(db, entry.tenant.tenant_id, async (trx) => {
        await trx.executeQuery(
          sql`update tenant_settings set daily_redemption_limit = ${DEFAULT_TENANT_SETTINGS.daily_redemption_limit},
                negative_balance_case_days = ${DEFAULT_TENANT_SETTINGS.negative_balance_case_days},
                unmapped_retention_days = ${DEFAULT_TENANT_SETTINGS.unmapped_retention_days},
                return_age_limit_days = ${DEFAULT_TENANT_SETTINGS.return_age_limit_days},
                earn_queue_concurrency = ${DEFAULT_TENANT_SETTINGS.earn_queue_concurrency}
              where tenant_id = ${entry.tenant.tenant_id}`.compile(trx),
        );
      });
    }
    const demo = await runLedgerDemo(db, ledger, tenantA.tenant_id, memberships[0]!.membership_id);

    // The step 3 demo (phase 3): a seeded campaign, approved (which funds
    // its budget through the ledger), simulated over a sample period.
    const demoCampaign = await ensureDemoCampaign(db, campaigns, tenantA.tenant_id, adminA.staff_user_id);
    const simulation = new SimulationService(db, campaigns);
    const campaignSimulation = await simulation.simulate(tenantA.tenant_id, demoCampaign.campaign_id, {
      invoice_from: '2026-11-01',
      invoice_to: '2026-11-30',
      samples: [{
        invoiceDate: '2026-11-10',
        membershipId: memberships[0]!.membership_id,
        tierOnInvoiceDate: 'VANG',
        lines: [
          { lineId: 'demo-1', lineNo: 1, skuId: 'SKU-A', quantity: 2, preTaxAmount: 1_200_000, channel: 'GT', outletType: 'SHOP', territory: 'HCM', distributorCode: 'DLV' },
          { lineId: 'demo-2', lineNo: 2, skuId: 'SKU-B', quantity: 1, preTaxAmount: 800_000, channel: 'GT', outletType: 'SHOP', territory: 'HCM', distributorCode: 'DLV' },
        ],
      }],
    });

    // The demo tokens: a real login needs the TOTP second factor and the
    // admin app does not exist yet, so the seed mints a 15 minute staff
    // access token per tenant and prints the curl commands a person runs.
    const jwtSecret = resolveJwtSecret(envConfig as never);
    const tokenA = await signAccessToken(
      { kind: 'staff', staffUserId: adminA.staff_user_id, tenantId: tenantA.tenant_id, roles: ['SUPER_ADMIN'] },
      jwtSecret,
    );
    const tokenB = await signAccessToken(
      { kind: 'staff', staffUserId: adminB.staff_user_id, tenantId: tenantB.tenant_id, roles: ['SUPER_ADMIN'] },
      jwtSecret,
    );
    const membershipA = memberships.find((entry) => entry.tenant.code === TENANT_A.code);
    const membershipB = memberships.find((entry) => entry.tenant.code === TENANT_B.code);
    if (!membershipA || !membershipB) {
      throw new Error('seed did not converge on both memberships');
    }
    return {
      tenantA: { tenant_id: tenantA.tenant_id, code: tenantA.code, display_name: tenantA.display_name },
      tenantB: { tenant_id: tenantB.tenant_id, code: tenantB.code, display_name: tenantB.display_name },
      phone: DEMO_PHONE,
      shop_identity_id: membershipA.shop_identity_id,
      membershipA: membershipA.membership_id,
      membershipB: membershipB.membership_id,
      adminA: adminA.staff_user_id,
      adminB: adminB.staff_user_id,
      makerA: makerA.staff_user_id,
      checkerA: checkerA.staff_user_id,
      makerB: makerB.staff_user_id,
      checkerB: checkerB.staff_user_id,
      tokenA,
      tokenB,
      port: Number(env.PORT) || 3000,
      demo,
      campaignSimulation,
    };
  } finally {
    await db.destroy();
    await platformDb.destroy();
  }
}

async function main(): Promise<void> {
  const seed = await runSeed();
  console.log('Seed converged. Demo state:');
  console.log(`  tenant A  ${TENANT_A.name}  code=${TENANT_A.code}  accent=${TENANT_A.accent}`);
  console.log(`  tenant B  ${TENANT_B.name}  code=${TENANT_B.code}  accent=${TENANT_B.accent}`);
  console.log(`  shop      Cua Hang Minh  phone=${seed.phone}`);
  console.log(`            membership A=${seed.membershipA}`);
  console.log(`            membership B=${seed.membershipB}`);
  console.log('  staff     maker@<code>.example and checker@<code>.example per tenant (TM_MAKER, TM_CHECKER)');
  console.log('');
  console.log('Step 2 ledger demo (EARN 500, hold+REDEEM 200, EXPIRE for the run month):');
  console.log(`  EARN     txn=${seed.demo.earnTxnId}`);
  console.log(`  REDEEM   txn=${seed.demo.redeemTxnId ?? '(not posted)'}`);
  console.log(`  EXPIRE   txn=${seed.demo.expireTxnId ?? `(nothing past expiry for ${seed.demo.runMonth})`}`);
  console.log(`  balances shop_points stored=${seed.demo.stored} rebuilt=${seed.demo.rebuilt} equal=${seed.demo.stored === seed.demo.rebuilt}`);
  console.log('');
  console.log('Step 3 campaign demo (a seeded campaign simulated over a sample period):');
  console.log(`  simulation points_total=${seed.campaignSimulation.points_total} budget_used_pct=${seed.campaignSimulation.budget_used_pct}%`);
  console.log('');
  console.log('Demo commands (tenant A cannot read tenant B):');
  console.log("  # 1. Tenant A lists its shops: only tenant A's membership appears.");
  console.log(`  curl -s http://localhost:${seed.port}/v1/shops -H "Authorization: Bearer ${seed.tokenA}"`);
  console.log('');
  console.log("  # 2. Tenant A patches tenant B's membership: 404 NOT_FOUND envelope.");
  console.log(`  curl -s -X PATCH http://localhost:${seed.port}/v1/shops/${seed.membershipB} -H "Authorization: Bearer ${seed.tokenA}" -H "Content-Type: application/json" -d '{"status":"BLOCKED"}'`);
  console.log('');
  console.log("  # 3. Tenant B lists its shops: only tenant B's membership appears.");
  console.log(`  curl -s http://localhost:${seed.port}/v1/shops -H "Authorization: Bearer ${seed.tokenB}"`);
  console.log('');
  console.log('  Tokens last 15 minutes; re-run the seed to mint fresh ones.');
}

// CLI entry only: vitest imports runSeed() from test/global-setup.ts and must
// not trigger the demo print, so main() runs only when this file is the entry.
const invokedAsCli = /seed\.ts$/.test((process.argv[1] ?? '').replace(/\\/g, '/'));
if (invokedAsCli) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
