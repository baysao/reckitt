/**
 * Vitest globalSetup: seeds the compose database once per invocation.
 *
 * Why the .env load happens here and not on the command line: vitest is
 * started through pnpm without node's --env-file flag, and that flag never
 * reaches vitest's workers either, so the process environment starts
 * without DATABASE_URL and friends. This file loads loyalty-api/.env into
 * process.env (test/support/env.ts, a dependency-free parser) and then
 * runs the seed (scripts/seed.ts runSeed(), the same entry the CLI demo
 * uses). globalSetup runs before any worker spawns, so the env vars are
 * inherited by every test thread afterwards. Works on Windows and bash
 * alike: no shell features, only node APIs.
 *
 * The seed is idempotent and converges (plan 01-04 Task 2), so every
 * `pnpm test` and `pnpm test:isolation` run starts from the same two
 * tenants. The compose stack must be up and migration 0002 applied:
 *   wsl docker compose up -d   (from loyalty-api)
 *   node --env-file=.env ./node_modules/tsx/dist/cli.mjs scripts/migrate.mjs
 */
import { Kysely, PostgresDialect, sql } from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';
import { loadDotEnv } from './support/env';
import { runSeed } from '../scripts/seed';
import { KyselyDatabase, withTenantTransaction } from '../src/common/tenancy/tenant-context';

/**
 * Removes the run's throwaway tenants: every tenant whose code starts
 * with e2e- (the console-driven e2e suites and the ledger smoke) plus its
 * memberships and the tenant-scoped rows the app role may delete. The
 * seeded tenants persist; this is DEBT-012's teardown (accumulated e2e
 * tenants once broke the first demo assertion through pagination).
 *
 * Ledger rows (accounts, balances, holds, lots) carry no DELETE grant for
 * any application role on purpose - the ledger is append-only at the
 * application layer - so they stay behind as orphans of the deleted
 * tenant: inert, row-level-security-invisible, and bounded per run.
 * Best-effort by design: hygiene must never fail a run.
 */
async function removeE2eTenants(): Promise<void> {
  const env = process.env as Record<string, string | undefined>;
  if (!env.DATABASE_URL || !env.PLATFORM_DATABASE_URL) {
    return;
  }
  let db: KyselyDatabase | undefined;
  let platformDb: KyselyDatabase | undefined;
  try {
    db = new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: env.DATABASE_URL }) }) });
    platformDb = new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: env.PLATFORM_DATABASE_URL }) }) });
    const tenants = await platformDb.executeQuery(
      sql`select tenant_id from tenant where code like 'e2e-%'`.compile(platformDb),
    );
    for (const row of tenants.rows as { tenant_id: string }[]) {
      const tenantId = row.tenant_id;
      try {
        await withTenantTransaction(db, tenantId, async (trx) => {
          // shop_identity is a platform-wide table (0001): it has no
          // tenant_id, so its rows are reached through the tenant's
          // memberships - captured before the membership delete, applied
          // after it (the membership rows hold the foreign keys).
          const identities = await trx.executeQuery(
            sql`select shop_identity_id from shop_membership where tenant_id = ${tenantId}`.compile(trx),
          );
          for (const table of ['consent_record', 'approval', 'membership_tier_history', 'staff_role', 'tenant_settings', 'shop_membership']) {
            await trx.executeQuery(sql`delete from ${sql.raw(table)} where tenant_id = ${tenantId}`.compile(trx));
          }
          for (const identity of identities.rows as { shop_identity_id: string }[]) {
            await trx.executeQuery(sql`delete from shop_identity where shop_identity_id = ${identity.shop_identity_id}`.compile(trx));
          }
        });
        await platformDb.executeQuery(sql`delete from tenant where tenant_id = ${tenantId}`.compile(platformDb));
      } catch (error) {
        // leave the tenant for the next run's pass, but never silently:
        // a hygiene failure that hides is a hygiene failure that grows.
        console.warn(`hygiene: could not fully remove tenant ${tenantId}: ${(error as Error).message.split('\n')[0]}`);
      }
    }
  } catch {
    // the compose stack may be down; hygiene is best-effort
  } finally {
    await db?.destroy().catch(() => undefined);
    await platformDb?.destroy().catch(() => undefined);
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  loadDotEnv();
  await runSeed();
  await ensurePgbossSchema();
  return async () => {
    await removeE2eTenants();
  };
}

/**
 * Provisions pg-boss's schema for the test run: the campaign approval
 * posts LedgerPosted through the real publisher, whose send needs the
 * pgboss tables. In deployment the worker's start() owns this (phase 5
 * wires it); the harness does it here so api-mode e2e boots can publish.
 */
async function ensurePgbossSchema(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    return;
  }
  try {
    // The schema is created as schema_owner (the migration role - the app
    // role cannot CREATE SCHEMA), then the app role receives the rights
    // pg-boss's send path needs. Production mirrors this at deploy time
    // (the worker's start() or the migration runner) - DEBT-021 tracks it.
    const { default: PgBoss } = await import('pg-boss');
    const boss = new PgBoss({ connectionString: url });
    await boss.start();
    await boss.stop();
    const { Kysely, PostgresDialect } = await import('kysely');
    // @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
    const { Pool } = await import('pg');
    const ownerDb = new Kysely({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: url }) }) });
    await ownerDb.executeQuery(sql`grant usage on schema pgboss to app`.compile(ownerDb));
    await ownerDb.executeQuery(sql`grant select, insert, update, delete on all tables in schema pgboss to app`.compile(ownerDb));
    await ownerDb.destroy();
  } catch (error) {
    console.warn(`hygiene: could not provision the pgboss schema: ${(error as Error).message.split('\n')[0]}`);
  }
}
