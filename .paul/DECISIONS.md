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

## D-005: Open Question 11 defaults confirmed unchanged (expiry, tiers, stacking, price basis, grace, operating values)
- **Date:** 2026-11-11 -> confirmed 2026-11-14  **Plan:** phase 3 gate (DEBT-002)  **Status:** decided
- **Decision:** The owner confirmed every Open Question 11 default unchanged, in four groups: (1) expiry - 12 months, end of the posting month, oldest first by expires_on then lot_id, returns own-line-first, held points never expire, negative balances never expire; (2) the tier ladder - Thanh Vien x1.0 / Bac 5,000 x1.1 / Vang 20,000 x1.2 / Kim cuong 60,000 x1.5 on previous-quarter EARN points, +/-1 level per quarter; (3) stacking only when both campaigns are can_stack (earliest-started wins otherwise), pre-tax after-discount price basis unless the campaign says post-tax, round down to whole points, 7-day grace (maker range 0-30); (4) the operating values - daily redemption limit 3 (1-20), negative-balance case 30 days, unmapped retention 30 days, return age limit 180 days, OTP 6 digits/5 min/3 per 15 min/10 per device/day, PIN 5/15 min, GPS 30 m, API rate 50 rps/100 burst, queue alerts 10,000/15 min.
- **Why:** the ROADMAP gates phase 3 on this confirmation; the spec's OQ11 entry now records the confirmation (the section 6 defaults and the operating values are facts, not proposals), and PLANNING.md rides the next EGM sync.
- **Evidence:** the four-group confirmation in this session; spec OQ11 entry amended (design/specs/loyalty-system.md Open Questions section).

## D-006: The rule engine's caller contract (phase 4's earn/return jobs own the fence)
- **Date:** 2026-11-15  **Plan:** phase 3 unify  **Status:** decided
- **Decision:** evaluate() sees ONE campaign version and owns window/grace/scope eligibility, base computation, the multiplier, caps and the Explanation. The CALLER owns: the exclusion-list drop (the legal list cannot be overridden), stacking resolution between campaigns (earliest started wins - the spec's stacking.spec belongs to the caller layer, not the engine), reading tierOnInvoiceDate from membership_tier_history and earnedSoFar from campaign_earned, and posting through the ledger via BudgetService.postCampaignEarn (the budget gate). The return job additionally owns: crediting issuer for ENDED/CLOSED campaigns, the BUDGET_EXHAUSTED reactivation on returned budget, and the campaign_earned treatment on returns (unsettled in the spec - carried by DEBT-022).
- **Why:** the spec's verbatim EvaluateInput carries neither exclusions nor stacking context, so the engine cannot own them; recording the contract here keeps phase 4's planner from assigning them to the engine.
- **Evidence:** evaluate.ts docblock; 03-02-SUMMARY written assumptions; the phase-3 reflect finding.
