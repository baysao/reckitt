---
phase: 01-tenancy-identity
plan: 02
subsystem: api
tags: [postgres, rls, kysely, pg-boss, jwt, jose, argon2, otplib, aes-256-gcm, hmac, migrations, squawk]

# Dependency graph
requires:
  - phase: 01-tenancy-identity plan 01
    provides: the loyalty-api scaffold, the compose database with three roles, the pinned dependency set
provides:
  - migration 0001_platform.sql: roles (guarded), citext, current_tenant() and apply_tenant_rls() helpers, seven platform tables with per-table grants
  - the transaction kernel: withTenantTransaction (fail-closed tenant scoping via set_config), platformOps (second pool + same-transaction audit record), uuidv7 helper
  - same-transaction domain events: publish(trx, name, payload) as pg-boss jobs with an adapter running on the open Kysely transaction
  - column crypto: AES-256-GCM with key_version envelopes, HMAC-SHA256 blind index, E.164 normalisation
  - auth machinery: JWT access tokens (15 min), opaque refresh rotation with reuse-revokes-family, OTP generation/hashing/rate limits, PIN hashing and lockout, distributor HMAC verification with a replay window
affects: [01-03 (identity module imports the kernel contract), 01-04 (isolation suites), phase 2 (ledger uses the kernel), every module]

# Tech tracking
tech-stack:
  added: [squawk-cli via npx (migration lint)]
  patterns: [fail-closed tenant scoping with set_config, same-transaction event jobs (no outbox), pure cores with injected executor/store seams, named error classes mapping to api.md codes, guarded idempotent role creation in migrations]

key-files:
  created: [loyalty-api/migrations/0001_platform.sql, loyalty-api/src/common/tenancy/tenant-context.ts, loyalty-api/src/common/events/publish.ts, loyalty-api/src/common/events/events.ts, loyalty-api/src/common/crypto/column-crypto.ts, loyalty-api/src/common/auth/tokens.ts, loyalty-api/src/common/auth/credentials.ts, loyalty-api/src/common/auth/otp.ts, loyalty-api/src/common/auth/pin.ts, loyalty-api/src/common/auth/hmac.ts, loyalty-api/scripts/check-migrations.mjs, loyalty-api/scripts/migrate.mjs]
  modified: [loyalty-api/package.json (migrate and lint:migrations scripts), loyalty-api/src/common/common.module.ts, loyalty-api/.env.example, loyalty-api/docker/init/001-roles.sql]

key-decisions:
  - "Migration 0001 guards role creation with catalog checks because the compose init already creates the three roles LOGIN"
  - "squawk rules prefer-bigint-over-smallint, prefer-bigint-over-int and require-concurrent-index-creation are excluded, each contradicting the reviewed schema.md conventions or the transactional migration runner"
  - "publish is a factory-bound method (createEventPublisher(boss).publish) so no ambient boss state exists; the contracted call shape is preserved"
  - "refresh rotation is a pure evaluateRefresh decision against a record; the store and writes stay with the identity module"

patterns-established:
  - "every transaction opens through withTenantTransaction; a tenant-less transaction is refused except inside platformOps"
  - "platformOps writes its audit record in the SAME transaction as the work"
  - "named error classes per api.md code (REFRESH_INVALID, RATE_LIMITED, PIN_WEAK, ...)"
  - "migrations carry SET lock_timeout / SET statement_timeout at the top"

# Metrics
duration: 115min
started: 2026-11-14T13:10:00+07:00
completed: 2026-11-14T15:05:00+07:00
description: "Migration 0001 with roles, RLS helpers and platform tables, plus the tenant transaction kernel, same-transaction events, column crypto and the auth machinery"
type: Summary
about: "loyalty-system"
---

# Phase 1 Plan 02: Platform Schema and Common Kernel Summary

**Migration 0001 applied twice-clean (guarded roles, citext, RLS helpers, seven platform tables, per-table grants) and the common kernel every module stands on: fail-closed tenant transactions, same-transaction pg-boss events, column crypto, and the auth machinery, 61 tests green.**

## Performance

| Metric | Value |
|--------|-------|
| Duration | 115 minutes |
| Started | 2026-11-14T13:10:00+07:00 |
| Completed | 2026-11-14T15:05:00+07:00 |
| Tasks | 3 completed |
| Files modified | 21 |

## Acceptance Criteria Results

| Criterion | Status | Notes |
|-----------|--------|-------|
| AC-1: Migration 0001 applies and lints clean | Pass | pnpm migrate twice (second run: no migrations to run); seven platform tables present; both RLS functions exist; lint passes (custom checks 7 tables classified against schema.md, squawk 0 issues with the documented exclusions) |
| AC-2: Tenant context refuses tenant-less transactions; platform_ops works | Pass | MissingTenantError unit-tested; DB-backed smoke: real platformOps wrote the audit row (actor qualify-01-02, jsonb detail) through the platform_ops pool in the same transaction |
| AC-3: Events are jobs inside the same transaction | Pass | delegate probe: a real PgBoss instance routed its INSERT through the adapter onto an open Kysely transaction, on both the constructor-db path and the per-send { db } path publish uses; payload types carry tenantId and correlationId |
| AC-4: Auth machinery behaves per contract | Pass | refresh reuse revokes the family; OTP 4th request per phone refused (RATE_LIMITED) and 11th per device; PIN lockout after 5 wrong entries for 15 minutes with OTP reset; JWT claims round-trip (shop and staff shapes) with 15-minute expiry |

## Accomplishments

- The RLS recipe exists once (current_tenant + apply_tenant_rls) and is reused by 0002+; a tenant-less transaction cannot silently return zero rows because the kernel refuses to open one.
- Domain events are pg-boss jobs created inside the business transaction - commit writes the event, rollback discards it, with no outbox table and no relay.
- The auth machinery covers the whole api.md section 2 token surface: 15-minute JWTs with shop/staff claim shapes, device-bound refresh rotation with family revocation on reuse, Redis-counted OTP limits, the PIN lockout state machine, and the distributor HMAC with a 5-minute replay window and timing-safe comparison.

## Task Commits

| Task | Commit | Type | Description |
|------|--------|------|-------------|
| Task 1: Migration 0001 + migration lint | `52c99a9` | feat | Guarded roles, citext, RLS helpers, platform tables, grants; check-migrations.mjs and scripts/migrate.mjs |
| Task 2: Transaction kernel | `52c99a9` | feat | tenant-context, events/publish, column-crypto with unit tests |
| Task 3: Auth machinery | `52c99a9` | feat | tokens, credentials, otp, pin, hmac with unit tests |

Plan facts patch: `01b923f` lineage (01-02-PLAN.md facts updated with the measured roles constraint before execution).

## Files Created/Modified

| File | Change | Purpose |
|------|--------|---------|
| `loyalty-api/migrations/0001_platform.sql` | Created | Roles (guarded), extension, RLS helpers, seven platform tables, per-table grants |
| `loyalty-api/src/common/tenancy/tenant-context.ts` | Created | withTenantTransaction, platformOps, executor seam, uuidv7 |
| `loyalty-api/src/common/events/events.ts`, `publish.ts` | Created | Event names and payload types; same-transaction publisher |
| `loyalty-api/src/common/crypto/column-crypto.ts` | Created | E.164 normalisation, AES-256-GCM with key_version, blind index |
| `loyalty-api/src/common/auth/tokens.ts` | Created | Access token signing/verification, refresh rotation decision |
| `loyalty-api/src/common/auth/credentials.ts` | Created | argon2 passwords, TOTP verification, staff login lockout |
| `loyalty-api/src/common/auth/otp.ts` | Created | OTP generation/hashing and the rate limiter |
| `loyalty-api/src/common/auth/pin.ts` | Created | PIN format/hash/verify and the lockout state machine |
| `loyalty-api/src/common/auth/hmac.ts` | Created | Distributor HMAC verification with replay protection |
| `loyalty-api/scripts/check-migrations.mjs`, `scripts/migrate.mjs` | Created | Migration lint and the schema_owner runner wrapper |
| `loyalty-api/test/common/tenancy.spec.ts`, `events.spec.ts`, `crypto.spec.ts`, `auth.spec.ts` | Created | 61 tests total across the kernel and auth machinery |

## Decisions Made

| Decision | Rationale | Impact |
|----------|-----------|--------|
| Guarded role creation in 0001 | The compose init creates the roles LOGIN before any migration (measured in 01-01) | 0001 applies on both the compose database and a fresh database |
| squawk exclusions with documented reasons | prefer-bigint-over-smallint/int contradict schema.md S9-02 (smallint counters, int versions); require-concurrent-index-creation is impossible inside the transactional runner | The lint stays strict on every other rule; the reasons live in check-migrations.mjs |
| publish bound via createEventPublisher(boss) | A bare export would need ambient boss state (hidden mutable state) | Call sites keep the contracted publish(trx, name, payload) shape |
| withTenantTransaction(db, null, fn) does not compile without allowPlatformOps | The illegal call is unrepresentable (type-system discipline); the runtime MissingTenantError still guards dynamic callers | Overloads in the binding contract |
| HTTP-independent pure cores with executor/store seams | The refusal, rotation and rate-limit rules are testable without a database | DB-backed verification lands in 01-04's suites against the real compose stack |

## Deviations from Plan

### Summary

| Type | Count | Impact |
|------|-------|--------|
| Auto-fixed | 6 | Tooling and correctness fixes, no scope creep |
| Scope additions | 0 | - |
| Deferred | 0 | No new debt rows |

**Total impact:** the plan's substance delivered as written; deviations are confined to tooling reality.

### Auto-fixed Issues

**1. Tooling [squawk rule exclusions]**
- **Found during:** Task 1 qualify
- **Issue:** three squawk rules contradict the reviewed schema.md conventions (smallint/int counters) or the transactional runner (CONCURRENTLY)
- **Fix:** excluded via the lint:migrations command line, with the reasons recorded in check-migrations.mjs
- **Files:** package.json
- **Verification:** lint passes on both migrations while still rejecting DROP/RENAME and unclassified tables
- **Commit:** 52c99a9

**2. Tooling [check-migrations regex missed CREATE TABLE IF NOT EXISTS]**
- **Found during:** Task 1 qualify
- **Issue:** after adding IF NOT EXISTS (squawk hygiene), the classifier found 0 tables
- **Fix:** the create-table regex accepts the optional IF NOT EXISTS; the check merged into one pass (a tenant table with RLS no longer double-fails)
- **Files:** scripts/check-migrations.mjs
- **Verification:** 7 tables checked in 0001, 22 in both files, lint green
- **Commit:** 52c99a9

**3. Privileges [citext needs database-level CREATE for schema_owner]**
- **Found during:** Task 1 qualify
- **Issue:** CREATE EXTENSION citext failed as schema_owner (trusted extensions still need CREATE on the database)
- **Fix:** GRANT CREATE ON DATABASE to schema_owner in the compose init and applied to the live database
- **Files:** docker/init/001-roles.sql
- **Verification:** pnpm migrate applies 0001 including the extension
- **Commit:** 52c99a9

**4. Correctness [test import depth]**
- **Found during:** Task 3 qualify
- **Issue:** the auth spec imported ../src/common/... from test/common/ (one level short); tsc did not catch it because tsconfig excludes test
- **Fix:** ../../src/common/... matching the working specs; relative imports made extensionless per the repo convention
- **Files:** test/common/auth.spec.ts, src/common/auth/credentials.ts
- **Verification:** the full auth suite loads and passes
- **Commit:** 52c99a9

**5. Correctness [four auth test bugs]**
- **Found during:** Task 3 qualify
- **Issue:** missing imports (hashPassword, AccountLockedError, resetLock); the device-limit fixture tripped the phone limit first; recordFailedLogin throws on the locking failure (the test expected a return)
- **Fix:** corrected imports and fixtures; the lock test asserts the throw plus the bumped state
- **Files:** test/common/auth.spec.ts
- **Verification:** 61/61 tests green
- **Commit:** 52c99a9

**6. Environment [delegate concurrency]**
- **Found during:** Task 1 delegation
- **Issue:** two background agents exceeded the user's concurrency limit and were stopped
- **Fix:** the remaining work ran in the main thread (the poteto-mode feature playbook's owner-the-diff mode)
- **Files:** none
- **Verification:** the tasks completed and qualified as written
- **Commit:** 52c99a9

### Deferred Items

None - no new rows in `.paul/DEBT.toml` from this plan.

## Issues Encountered

| Issue | Resolution |
|-------|------------|
| The first background delegate for Task 1 was stopped by a concurrency limit | The work ran in the main thread; the second delegate (kernel) completed before the swap to main-thread execution |
| vite failed to resolve the auth spec's imports | Root cause: import depth (../ vs ../../), not tooling; diagnosed with DEBUG=vite:resolve and fixed |
| node-pg-migrate needs a schema_owner connection while DATABASE_URL holds the app role | scripts/migrate.mjs prefers MIGRATION_DATABASE_URL, wired through node --env-file=.env |

## Reflect and RSI

reflect: cstack-reflect run at apply and again at this unify. Findings: L-003 (candidate at apply; validated at unify after the DEBT-009 experiment passed on the completed tree), L-004 (candidate - delegate concurrency limit), L-005 predecessor discussion (DI break caught at boot; encoded as L-005 during 01-03). Deferred: DEBT-009 (experiment rerun) - discharged at unify with typecheck:tests adopted and wired into CI.
rsi: the L-003 experiment was attempted at apply (polluted by in-flight delegate modules, deferred per the debt-row prescription) and completed at unify (tsc -p tsconfig.test.json clean; 7 real test-tree type errors found and fixed during the rerun). rsi skill itself not invoked - noted as a routing gap for the reflect panel.

## Next Phase Readiness

**Ready:**
- The kernel contract consumed by 01-03: withTenantTransaction, platformOps, uuidv7, token machinery, OtpRateLimiter, column crypto - all exported with the names the binding contract fixed
- Migration 0002's preconditions: apply_tenant_rls available, citext installed, roles present
- The refresh_token, otp_challenge and shop_identity tables the identity module needs

**Concerns:**
- PLATFORM_DATABASE_URL, MASTER_KEY, BLIND_INDEX_KEY, MASTER_KEY_VERSION and JWT_SECRET are dev values in .env; production sources wait on Open Question 8
- The kernel's Kysely handles are untyped (<any>) until the generated schema types arrive with 0002's consumers

**Blockers:** None

---
*Built with PAUL Framework v1.4*
*Phase: 01-tenancy-identity, Plan: 02*
*Completed: 2026-11-14*
