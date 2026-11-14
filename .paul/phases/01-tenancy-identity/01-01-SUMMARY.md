---
phase: 01-tenancy-identity
plan: 01
subsystem: infra
tags: [nestjs, pnpm, docker-compose, postgres, redis, minio, garage, sftp, ci, adr]

# Dependency graph
requires:
  - phase: none (first plan)
    provides: nothing; this is the foundation
provides:
  - loyalty-api repository scaffold: NestJS 11 on Node 22, pinned dependency majors, full script table, coverage thresholds 90/75
  - RUN_MODE registry (api, worker, scheduler) with UnknownRunModeError refusal
  - docker compose local stack: PostgreSQL 16 with three roles, Redis 7, Garage object storage with the loyalty-local bucket, SFTP with three distributor folders, fake UrBox and Got It partners
  - infra requirements file and ADRs 0001 to 0006 (decisions D1 to D6)
  - CI workflow running build, lint and typecheck
affects: [01-02, 01-03, 01-04, all later phases (compose contract)]

# Tech tracking
tech-stack:
  added: [NestJS 11, Kysely 0.27, pg-boss 10, node-pg-migrate 7, Vitest 2, ioredis 5, jose, argon2, otplib, dxflrs/garage v1.1.0]
  patterns: [RUN_MODE registry table, typed run-mode selection with exhaustive compile-time rows]

key-files:
  created: [loyalty-api/package.json, loyalty-api/src/main.ts, loyalty-api/src/run-modes.ts, loyalty-api/src/app.module.ts, loyalty-api/docker-compose.yml, loyalty-api/docker/init/001-roles.sql, loyalty-api/docker/garage.toml, loyalty-api/docker/garage-init.sh, loyalty-api/infra/README.md, loyalty-api/docs/adr/0001-shop-identity.md through 0006-four-repositories.md]
  modified: [loyalty-api/.env.example]

key-decisions:
  - "Garage replaces MinIO as the local object store (owner decision D-001 in .paul/DECISIONS.md)"
  - "docker compose init creates the three roles LOGIN before any migration; migration 0001 must tolerate pre-existing roles"
  - "CommonJS TypeScript settings (NestJS 11 default); the plan's avoid-note about ESM was a drafting error"
  - "HTTP listening scoped to api run mode; worker and scheduler boot and exit cleanly until job consumers arrive"

patterns-established:
  - "compose service names, host ports and volume names are a stable contract documented in the docker-compose.yml header"
  - "dev secrets live in .env (gitignored) with placeholders in .env.example"
  - "required-var interpolation (${VAR:?}) fails compose fast when .env is incomplete"

# Metrics
duration: 73min
started: 2026-11-14T11:57:00+07:00
completed: 2026-11-14T13:10:00+07:00
description: "Runnable NestJS 11 loyalty-api shell with pinned deps, three run modes and a verified local docker stack on Garage"
type: Summary
about: "loyalty-system"
---

# Phase 1 Plan 01: Scaffold and Local Environment Summary

**A runnable NestJS 11 loyalty-api shell (pinned deps, RUN_MODE registry, CI) plus a verified local docker stack: PostgreSQL 16 with three roles, Redis 7, Garage object storage with the loyalty-local bucket, SFTP and two fake partners.**

## Performance

| Metric | Value |
|--------|-------|
| Duration | 73 minutes |
| Started | 2026-11-14T11:57:00+07:00 |
| Completed | 2026-11-14T13:10:00+07:00 |
| Tasks | 2 completed |
| Files modified | 25 |

## Acceptance Criteria Results

| Criterion | Status | Notes |
|-----------|--------|-------|
| AC-1: Repository builds and lints clean | Pass | pnpm install/build/lint/tsc --noEmit all exit 0; coverage thresholds 90/75 configured in vitest.config.ts |
| AC-2: RUN_MODE selects the run mode | Pass | api boots and listens (/v1/health 200, Swagger /docs 200); worker and scheduler boot without the HTTP surface; RUN_MODE=bogus exits 1 with UnknownRunModeError before any listen |
| AC-3: docker compose brings up the local stack | Pass | verified live in WSL docker: three roles (app:false, platform_ops:true, schema_owner:false), Redis PING, bucket loyalty-local created, three SFTP folders, both fake partners answer /health |
| AC-4: CI runs build and lint | Pass | .github/workflows/ci.yml with pnpm setup, install (frozen lockfile), build, lint, tsc |

## Accomplishments

- The four-repository plan's first repository exists and runs in three modes, with the full script table from the spec (test:isolation, test:ledger, lint:migrations, contract:check, migrate, seed).
- The local environment is reproducible from a wiped volume: compose up bootstraps roles, bucket and SFTP folders, and the Garage bootstrap job is idempotent.
- ADRs 0001 to 0006 record decisions D1 to D6 with date and owner.

## Task Commits

Each task committed atomically:

| Task | Commit | Type | Description |
|------|--------|------|-------------|
| Task 1: Scaffold loyalty-api | `d5a75bf` | feat | package.json with pinned majors, strict tsconfig, vitest thresholds, RUN_MODE registry, health module, ADRs, CI |
| Task 2: Local environment | `dda0851` | feat | docker compose stack (postgres roles init, redis, Garage, SFTP, fakes), infra requirements |

Plan metadata: `01b923f` (docs(paul): phase 1 plans 01-01 to 01-04 with loop state). Object store swap: `d343f83` (feat(api): swap local object store from MinIO to Garage).

## Files Created/Modified

| File | Change | Purpose |
|------|--------|---------|
| `loyalty-api/package.json` | Created | Pinned dependencies, full script table |
| `loyalty-api/src/main.ts`, `src/app.module.ts`, `src/run-modes.ts` | Created | RUN_MODE registry and bootstrap |
| `loyalty-api/src/common/common.module.ts`, `src/modules/health/` | Created | Shared config module and health surface |
| `loyalty-api/vitest.config.ts` | Created | Coverage thresholds 90 (core) / 75 (rest) |
| `loyalty-api/docker-compose.yml` | Created | The local stack (Garage after D-001) |
| `loyalty-api/docker/init/001-roles.sql` | Created | The three roles with default privileges and the database CREATE grant for trusted extensions |
| `loyalty-api/docker/garage.toml`, `garage-init.sh`, `garage-init.Dockerfile` | Created | Garage config and the idempotent admin-API bootstrap |
| `loyalty-api/test/fakes/{urbox,gotit}/` | Created | Fake partner health servers |
| `loyalty-api/infra/README.md` | Created | Infrastructure requirements (provider waits on Open Question 8) |
| `loyalty-api/docs/adr/0001` to `0006` | Created | Decision records D1 to D6 |

## Decisions Made

| Decision | Rationale | Impact |
|----------|-----------|--------|
| Garage replaces MinIO locally (D-001) | Docker Hub serves 401 for minio/* from this network; the dl.min.io binary is the licensed AIStor build | Local object lock is unavailable; the write-once guarantee moves to the managed provider (Open Question 8) |
| Compose init creates the three roles LOGIN | The migration runner logs in as schema_owner directly locally | Migration 0001 must tolerate pre-existing roles (constraint carried into 01-02 and documented in the init script header) |
| NestJS 11 default CommonJS settings | The spec mandates no module system; Nest 11 ESM is experimental | The plan's avoid-note about CommonJS was a drafting error, logged here |

## Deviations from Plan

### Summary

| Type | Count | Impact |
|------|-------|--------|
| Auto-fixed | 8 | Essential environment and dependency fixes, no scope creep |
| Scope additions | 0 | - |
| Deferred | 1 (DEBT-008, discharged same session) | Runtime stack verification deferred until an engine existed, then completed |

**Total impact:** environment-driven fixes; the plan's substance (scaffold + verified stack) delivered as written.

### Auto-fixed Issues

**1. Dependency [OpenTelemetry SDK package does not exist at package level]**
- **Found during:** Task 1
- **Issue:** the spec row "@opentelemetry SDK 1" has no npm package under that name
- **Fix:** installed the 1.x era SDK packages that do exist: sdk-trace-base 1.30, sdk-metrics 1.30, api 1.9
- **Files:** package.json, pnpm-lock.yaml
- **Verification:** build and require() probes pass
- **Commit:** d5a75bf

**2. Dependency [eslint 8 required by the spec-named .eslintrc.cjs]**
- **Found during:** Task 1
- **Issue:** the spec names .eslintrc.cjs, which is the eslint 8 format
- **Fix:** eslint 8.57 with @typescript-eslint 8
- **Files:** package.json, .eslintrc.cjs
- **Verification:** pnpm lint exits 0
- **Commit:** d5a75bf

**3. Build config [rootDir inference broke dist/main.js]**
- **Found during:** Task 1 qualify
- **Issue:** compiling test/ moved the emit root to the project root (dist/src/main.js)
- **Fix:** tsconfig excludes test and vitest.config.ts
- **Files:** tsconfig.json
- **Verification:** RUN_MODE boots against dist/main.js
- **Commit:** d5a75bf

**4. Runtime [HTTP listening in worker and scheduler modes]**
- **Found during:** Task 1 qualify
- **Issue:** the first draft listened in every mode; a worker run sat alive serving an empty socket
- **Fix:** listening scoped to api mode (AC-2 wording)
- **Files:** src/main.ts
- **Verification:** worker and scheduler boot and exit 0
- **Commit:** d5a75bf

**5. Registry [api row needed a real mode-specific module]**
- **Found during:** Task 1
- **Issue:** an all-empty registry could not demonstrate AC-2's mode selection
- **Fix:** HealthModule in the api row (allowed by the plan's health-surface provision)
- **Files:** src/run-modes.ts, src/modules/health/
- **Verification:** api mode loads HealthModule; worker does not
- **Commit:** d5a75bf

**6. Peer dependency [@nestjs/swagger 8 declares peers ^9||^10 against NestJS 11]**
- **Found during:** Task 1
- **Issue:** the pinned pair triggers a peer warning
- **Fix:** kept both pinned majors (a major bump needs review); boot evidence shows Swagger working (document built, UI 200)
- **Files:** package.json
- **Verification:** /docs 200 in api mode
- **Commit:** d5a75bf

**7. Environment [Docker Hub serves 401 for minio/*; AIStor binary is license-gated]**
- **Found during:** Task 2 qualify
- **Issue:** the official minio images cannot be pulled from this network and the dl.min.io binary refuses buckets without a license
- **Fix:** first a local build from the bitnamilegacy community binary; then the owner directed the Garage swap (D-001), removing the MinIO images entirely
- **Files:** docker-compose.yml, docker/garage.toml, docker/garage-init.sh
- **Verification:** full clean bootstrap plus an @aws-sdk/client-s3 round trip
- **Commit:** dda0851, then d343f83

**8. Environment [compose init roles differ from schema.md S9-13]**
- **Found during:** Task 2
- **Issue:** schema.md has 0001 create schema_owner NOLOGIN; locally the roles exist LOGIN before any migration
- **Fix:** documented in the init script header; migration 0001 (01-02) guards role creation
- **Files:** docker/init/001-roles.sql
- **Verification:** 0001 applies twice-clean on the live database
- **Commit:** dda0851

### Deferred Items

| Debt row | What is deferred | Trigger | Check |
|----------|------------------|---------|-------|
| DEBT-008 | Compose stack runtime verification (roles, bucket, SFTP, fakes) | event:docker-engine-available | compose up + psql role query |

DEBT-008 was discharged the same session (status = done) after the WSL docker engine was located and the stack verified live.

## Issues Encountered

| Issue | Resolution |
|-------|------------|
| No Docker Desktop on the host; docker CLI without an engine | The engine lives in the WSL Ubuntu distro: drive it with wsl.exe -e bash -c plus sudo -n (LEARNINGS L-001); the user confirmed the wsl route |
| WSL DNS resolution broken (systemd-resolved stub upstream dead, generateResolvConf = false) | A resolved.conf.d drop-in with public DNS upstreams, then a successful registry lookup |
| Docker Hub transient rate limit during the parallel image pull | Serial pulls with retries succeeded for postgres, redis, atmoz/sftp; the minio/* repos stayed 401, which led to D-001 |
| Garage image ships only the binary (no shell) | The init job runs on alpine with curl and jq against the admin API, replacing the CLI-in-sidecar approach after RPC quorum failures |

## Reflect and RSI

reflect: cstack-reflect run at apply (2026-11-14). Findings: L-001 (validated - WSL docker route) and L-002 (validated - registry 401s and the Garage path) filed to LEARNINGS.md; no rules or decisions beyond D-001.
rsi: no experiment candidates - both findings are environment facts verified by passing checks (compose bring-up, registry probe), so no before-and-after comparison was needed.

## Next Phase Readiness

**Ready:**
- The compose contract (service names, ports, volumes) that every later suite builds against
- Migration 0001's preconditions documented (roles pre-exist, database CREATE grant for citext)
- The Garage S3 endpoint, region and deterministic dev credentials in .env.example, with scripts/verify-s3.mjs as the round-trip check

**Concerns:**
- Garage does not implement S3 Object Lock: the local write-once guarantee for the audit bucket is deferred to the managed provider (Open Question 8)
- The spec's docker-compose section still names MinIO; update it through the next spec review cycle
- Unpinned images (garage, alpine, atmoz/sftp) float on latest; pin when Open Question 8 fixes the production provider

**Blockers:** None

---
*Built with PAUL Framework v1.4*
*Phase: 01-tenancy-identity, Plan: 01*
*Completed: 2026-11-14*
