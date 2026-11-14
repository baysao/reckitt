---
phase: 01-tenancy-identity
plan: 04
subsystem: api
tags: [master-data, audit, garage, seed, isolation, e2e, supertest, playwright, maker-checker]

# Dependency graph
requires:
  - phase: 01-tenancy-identity plans 01-03
    provides: the kernel, auth machinery, tenancy and identity modules, migration 0002, the compose stack
provides:
  - master-data module: the six api.md section 10 routes (imports with per-row errors, cursor shop listing, PATCH with audit, mappings with the phase-4 requeue seam, SKU ownership, per-date routes)
  - audit module: MUTATION/EXPORT interceptor, Garage JSONL archive job, platform audit listing with filters
  - scripts/seed.ts: idempotent two-tenant seed with demo commands and minted tokens
  - isolation e2e suites: 53 tests over every implemented endpoint across tenants A and B, the RLS fail-closed case, maker-checker through the API, PIN lockout and OTP limits
  - CI: test-and-isolation job with postgres and redis service containers, migrations, boot smoke
affects: [phase 2 (ledger wires the requeue seam and balance seam), phase 4 (intake reuses the import service), every phase (boot smoke is standing)]

key-files:
  created: [loyalty-api/src/modules/master-data/, loyalty-api/src/modules/audit/, loyalty-api/src/common/tenancy/business-date.ts, loyalty-api/scripts/seed.ts, loyalty-api/scripts/boot-smoke.mjs, loyalty-api/test/support/e2e-app.ts, loyalty-api/test/support/seeded-state.ts, loyalty-api/test/support/env.ts, loyalty-api/test/global-setup.ts, loyalty-api/test/isolation/, loyalty-api/test/approval/, loyalty-api/test/auth/]
  modified: [loyalty-api/src/run-modes.ts, loyalty-api/src/modules/tenancy/tenancy.service.ts, loyalty-api/vitest.config.ts, loyalty-api/.github/workflows/ci.yml, loyalty-api/tsconfig.json]

key-decisions:
  - "Tenant-scoped console writes moved from the platformOps pool to the app pool (grant authority measured: platform_ops has SELECT only on tenant tables)"
  - "The checkpoint was verified automatically through Playwright as the owner's proxy (owner instruction, 2026-11-14)"
  - "Routes PUT keys on visit_date (the applied route_plan schema is the authority; weekday rendering is phase 9)"
  - "Seed constructs services directly: tsx's esbuild transform emits no decorator metadata, so Nest DI cannot boot under tsx"

patterns-established:
  - "boot-smoke is a standing verification step in every plan and in CI"
  - "e2e suites boot the real module graph through Test.createTestingModule and drive supertest"
  - "vitest globalSetup runs the seed once per invocation"
  - "known-code OTP challenges let e2e verify verification flows without an SMS adapter"

# Metrics
duration: 52min
started: 2026-11-14T16:12:00+07:00
completed: 2026-11-14T17:04:00+07:00
description: "Master-data and audit modules with the idempotent seed, 53 isolation tests over every implemented endpoint, and the two-tenant isolation demo verified automatically through Playwright"
type: Summary
about: "loyalty-system"
---

# Phase 1 Plan 04: Master Data, Audit, Seed and Isolation Suites Summary

**The last build-order step 1 modules shipped (six master-data routes, audit interceptor with Garage JSONL archive, idempotent two-tenant seed), the isolation e2e suites cover every implemented endpoint across tenants A and B (53 tests, mutation-checked red-then-green), and the step 1 demo ran green through an automated Playwright verification.**

## Performance

| Metric | Value |
|--------|-------|
| Duration | 52 minutes (delegate 42 + suites delegate 38, overlapped with review) |
| Started | 2026-11-14T16:12:00+07:00 |
| Completed | 2026-11-14T17:04:00+07:00 |
| Tasks | 3 completed + checkpoint verified |
| Files modified | 30 |

## Acceptance Criteria Results

| Criterion | Status | Notes |
|-----------|--------|-------|
| AC-1: Master data surface per contract | Pass | imports 202 with per-row errors and FORMAT_UNSUPPORTED; mappings MAPPING_EXISTS with requeued_lines; SKU_OWNED_BY_OTHER never naming the other tenant; PATCH audited; live-verified on the compose stack |
| AC-2: Admin mutations and exports audited and archived | Pass | interceptor rows measured ({MUTATION, CONTROLLER, /v1/users, 201}); platform audit filters implemented; archive job round trip: 11 rows archived, 11 JSONL lines read back from bucket loyalty-local |
| AC-3: Isolation and maker-checker suites pass | Pass | 53 isolation tests across tenants A and B; the no-tenant fail-closed case counts zero rows; maker self-approval refused (SELF_APPROVAL_FORBIDDEN); PIN lockout e2e; OTP limits e2e; mutation check: breaking the membership filter turned the suite red (71 rows spanning both tenants), restore green |
| AC-4: The step 1 demo runs for a person (checkpoint) | Pass | owner directed automatic verification: Playwright drove the three demo assertions against the live app on port 3000 - A's list holds A's seeded membership without B's, A's PATCH of B's membership returns 404 NOT_FOUND, B's list holds B's seeded membership without A's. Evidence: checkpoint-01-04-isolation-demo.png |

## Accomplishments

- Build step 1 is functionally complete end to end: two tenants created, one shop linked to both, tenant isolation proven by suites AND by the live demo.
- The audit trail works in both directions: tenant audit rows via the kernel writer and platform rows via platformOps, archived daily to the write-once bucket's local stand-in.
- The test harness is reusable: bootApi compiles the real module graph, the seed resolves seeded state, and known-code OTP challenges verify verification flows without an SMS adapter.

## Task Commits

| Task | Commit | Type | Description |
|------|--------|------|-------------|
| Tasks 1-2: Master data, audit, seed | `31ec37a` | feat | Six routes, audit interceptor + Garage archive, idempotent seed |
| Task 3: Isolation and approval suites | next commit | test | 53 e2e tests, e2e harness, CI jobs, four root-cause source fixes |
| Checkpoint | next commit | docs | Playwright-verified demo evidence and this summary |

## Files Created/Modified

| File | Change | Purpose |
|------|--------|---------|
| `loyalty-api/src/modules/master-data/` (9 files) | Created | Imports, shops, mappings, SKU ownership, routes |
| `loyalty-api/src/modules/audit/` (3 files) | Created | Interceptor, Garage archive job, module |
| `loyalty-api/scripts/seed.ts`, `scripts/boot-smoke.mjs` | Created | Idempotent seed; standing DI boot check |
| `loyalty-api/test/support/`, `test/global-setup.ts`, `test/isolation/`, `test/approval/`, `test/auth/` | Created | The e2e harness and 53 isolation tests |
| `loyalty-api/.github/workflows/ci.yml` | Modified | test-and-isolation job with service containers |
| `loyalty-api/src/modules/tenancy/tenancy.service.ts` | Modified | Grant-authority fix: tenant-scoped console writes on the app pool |
| `loyalty-api/src/modules/identity/` (putPin, submitSettingsChange, account code, sku upsert) | Modified | Four root-cause fixes the suites exposed |

## Decisions Made

| Decision | Rationale | Impact |
|----------|-----------|--------|
| Tenant-scoped console writes on the app pool | Measured: platform_ops has SELECT only on tenant tables (Postgres 42501); the platform audit row still lands in the platformOps transaction | The two-transaction split leaves a tenant row alone on a second-transaction failure; retry is documented |
| Routes PUT keys on visit_date | The applied route_plan schema is the authority; weekday rendering is phase 9 | api.md shape deviation, noted for review |
| Checkpoint verified via Playwright (owner instruction) | The owner directed automatic verification of the human-verify checkpoint | Future checkpoints may use the same method on request |

## Deviations from Plan

### Summary

| Type | Count | Impact |
|------|-------|--------|
| Auto-fixed | 6 | One latent 01-03 grant bug, one audit-read grant gap, four root-cause source fixes |
| Scope additions | 0 | - |
| Deferred | 1 | DEBT-011 (platform_audit_record SELECT grant) |

**Total impact:** correctness fixes driven by live evidence; the plan's substance delivered as written.

### Auto-fixed Issues

**1. Grants [tenant-scoped console writes hit Postgres 42501]**
- **Found during:** task 1 seed run
- **Issue:** createTenant wrote staff_user/tenant_settings/staff_role through the platformOps pool, which migration 0002 grants SELECT only on tenant tables
- **Fix:** tenant-scoped writes moved to the app pool under tenant context; the platform audit row stays in the platformOps transaction
- **Files:** tenancy.service.ts
- **Verification:** seed converges twice; createTenant works live
- **Commit:** 31ec37a

**2. Grants [platform_audit_record SELECT missing for the audit listing]**
- **Found during:** task 2 runtime check
- **Issue:** GET /v1/platform/audit reads through platform_ops, granted INSERT only (42501); schema.md's grant table contradicts api.md section 15
- **Fix:** grant applied manually on the dev database; reconciliation filed as DEBT-011 (also: platform_ops lacks SELECT on staff_user for staff login, same class, folded into the row)
- **Files:** .paul/DEBT.toml
- **Verification:** has_table_privilege returns t
- **Commit:** pending (this summary's commit)

**3-6. Root-cause source fixes [putPin lock, settings version collision, distributor account code collisions, sku claim PK]**
- **Found during:** task 3 suite runs
- **Issue:** the suites exposed four genuine contract breaks (unwired PIN lock, approval UNIQUE collisions on repeated submissions, code collisions every ~65 s, PK violation on re-claimed SKUs)
- **Fix:** each fixed at the failure site, none weakened
- **Verification:** 208/208 tests green twice, converging
- **Commit:** next commit

### Deferred Items

| Debt row | What is deferred | Trigger | Check |
|----------|------------------|---------|-------|
| DEBT-011 | platform_audit_record SELECT grant for platform_ops (plus staff_user SELECT for staff login) via migration or schema.md amendment | phase:01 | has_table_privilege command |

## Issues Encountered

| Issue | Resolution |
|-------|------------|
| tsx's esbuild transform emits no decorator metadata, so the seed could not boot the Nest graph | The seed constructs services directly; vitest gained a tsc.transpileModule pre-transform so the e2e testing modules get metadata |
| The suites' throwaway e2e-* tenants accumulate in the dev database (57 tenants observed) | Test hygiene concern noted; a cleanup pass in globalSetup teardown is future work |
| The first Playwright demo run failed on a too-strict assertion (item count 20 vs expected 1) | Root cause: suite-created fixtures share the seeded tenants and pagination caps at 20; the assertions were corrected to compare seeded membership ids, which is the actual isolation property |

## Reflect and RSI

reflect: phase-scope reflect panel (three reviewer lenses + synthesis) run at unify over all four summaries. Accepted findings: L-006 (candidate - an artifact without a trigger is not a fix; six instantiations), Session Rules R-1 to R-3 persisted to SPECIAL-FLOWS.md, DEBT-012 (suite hygiene) and DEBT-013 (spec drift) and DEBT-014 (CI never run) filed, DEBT-011's check tightened against vacuous discharge, D-003 (Playwright checkpoints) recorded. Backlog (skill-file edits awaiting owner approval): rsi description tune, paul-init refresh mode, paul-apply paul.toml sync gap, nestjs-expert step 5 boot check, poteto-mode brief shape, sibling flow audit.
rsi: no new experiment - the rerun of DEBT-009's experiment was completed earlier in this unify (see 01-02's section); the panel's remaining findings route to debt rows and rules, not to before-and-after comparisons.

## Next Phase Readiness

**Ready:**
- Phase exit gate: `debt.py --gate phase-01-exit` (DEBT-011 waits, non-blocking, with the grant applied manually)
- Phase 2 (ledger) inherits the kernel, the seeded tenants and the requeue/balance seams
- The e2e harness and boot smoke are standing infrastructure

**Concerns:**
- The dev database accumulates throwaway e2e tenants (57 observed); add suite cleanup in globalSetup teardown
- DEBT-002 (Open Question 11 defaults) blocks phase 3 and needs the owner before the rule engine is planned

**Blockers:** None

---
*Built with PAUL Framework v1.4*
*Phase: 01-tenancy-identity, Plan: 04*
*Completed: 2026-11-14*
