# Decisions

<!-- One entry per decision, newest last. Never edit a decided entry: supersede it
with a new entry that names the old id. -->

<!-- Design decisions D1 to D6 and the EGM-sync rule are recorded in
.paul/PROJECT.md Key Decisions, .paul/PLANNING.md and the spec; this store
collects the judgment calls made inside the PLAN/APPLY/UNIFY loop from here
on. -->

## D-001: Local dev object store is Garage, replacing MinIO
- **Date:** 2026-11-14  **Plan:** 01-01 (post-apply, owner instruction)  **Status:** decided
- **Decision:** The local docker compose object store is `dxflrs/garage:v1.1.0` (bucket loyalty-local via admin-API bootstrap in docker/garage-init.sh); the local MinIO workaround (docker/minio-server.Dockerfile, docker/mc.Dockerfile) is removed. Production hosting stays open under Open Question 8.
- **Why:** Docker Hub serves 401 for the minio/* repositories from this network (verified against the raw registry API with a valid bearer token; quay.io also 401) and the dl.min.io binary is the licensed AIStor build, so MinIO was unusable locally without a brittle binary-extraction workaround. Garage is a single static binary that pulls cleanly and speaks the S3 the app uses (verified with an @aws-sdk/client-s3 round trip). Owner instruction, 2026-11-14.
- **Evidence:** .paul/LEARNINGS.md L-002; loyalty-api/scripts/verify-s3.mjs passing against the fresh stack.

## D-002: Keep the tsc builder for nest build; reject SWC
- **Date:** 2026-11-14  **Plan:** 01-03 (tooling chore, owner approved the experiment)  **Status:** decided
- **Decision:** `nest build` stays on the tsc builder. SWC measured 1.8x faster compile (6,269 ms vs 3,442 ms on the same tree) but broke Nest DI at boot even with a .swcrc carrying legacyDecorator + decoratorMetadata (UnknownDependenciesException on ShopIdentityService, argument index 4). Reverted and uninstalled @swc/cli + @swc/core. Adopted instead: incremental tsc (tsBuildInfoFile; warm tsc --noEmit 4,297 ms vs 3,462 ms) and the vitest threads pool with isolate: false (8,217 ms vs 7,727 ms), plus scripts/boot-smoke.mjs as a standing qualification step.
- **Why:** compile speed is worthless if the artifact fails at boot; the build/verify chain (build, lint, tsc, 107 tests) never boots the app, so the break survived every compile check and only the boot check caught it.
- **Evidence:** the timings in this entry; /tmp boot logs; the mutation probe on scripts/boot-smoke.mjs (LEARNINGS L-005).

## D-003: Checkpoints verify automatically through Playwright when the owner directs it
- **Date:** 2026-11-14  **Plan:** 01-04 (checkpoint)  **Status:** decided
- **Decision:** checkpoint:human-verify gates run through Playwright (MCP browser tools) driving the live app on its real port (3000), with the evidence screenshot committed, whenever the owner directs automatic verification and the surface is API-drivable or browser-checkable.
- **Why:** the owner instruction replaced the manual gate on plan 01-04's demo; the method produced stronger evidence than a manual walkthrough (three scripted assertions with exact envelope codes) and the run is repeatable.
- **Evidence:** checkpoint-01-04-isolation-demo.png; the three PASS verdicts in the 01-04 SUMMARY AC-4.

## D-004: Expire protects held points by AGGREGATE, not per hold
- **Date:** 2026-11-14  **Plan:** 02-02 (unify pin)  **Status:** decided
- **Decision:** expire() expires at most (candidates − held) points, oldest first; the newest candidates survive regardless of which specific points an ACTIVE hold pins, and points released after their lot's expiry expire in the next monthly run (up to a month late). Deliberately not per-hold lot pinning - the schema has no hold-to-lot link and the aggregate keeps the sum(remaining) >= held identity without one.
- **Why:** implemented in 02-02 (lots.ts planExpiry) and recorded only in SUMMARY prose until the phase-2 reflect panel flagged it; the spec states the behavior in plain terms without pinning granularity (section 6 "Expiry and held points"), so the implementation's stronger granularity commitment is now pinned here. Phase 5 reconciliation and member statements derive expiry attribution from point_lot_consumption rows, never from lot expiry dates.
- **Evidence:** lots.ts planExpiry; 02-02-SUMMARY composition decisions; spec wording reconciliation rides the DEBT-013 event:spec-review trigger.
