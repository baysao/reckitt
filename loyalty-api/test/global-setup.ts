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
import { loadDotEnv } from './support/env';
import { runSeed } from '../scripts/seed';

export default async function globalSetup(): Promise<void> {
  loadDotEnv();
  await runSeed();
}
