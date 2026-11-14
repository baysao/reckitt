# Plan 02-03 — SUMMARY

Phase: 02-ledger · Plan: 03 · Applied: 2026-11-14

## What shipped

- `loyalty-api/test/ledger/harness.ts` — the property harness: the real
  LedgerService against the compose database, a recording publisher, the
  seeded tenant A fixtures (tenant + membership resolved through the
  granted paths), LEDGER_RUNS from env (default 100, nightly 10000),
  `createIsolatedTenant` (a throwaway e2e-ledger-* tenant with provisioned
  accounts, membership and campaign, for suites that need deterministic
  lot state), and `checkInvariants` (per account: projection == rebuild
  from postings, held == ACTIVE holds; per transaction: postings sum to
  zero).
- `loyalty-api/test/ledger/invariants.spec.ts` — fast-check (4.10.2) over
  random earn/return/redeem/refund/expire/adjust sequences on the seeded
  fixture; after each sequence the three invariants hold, sequences that
  drift the balance negative are accepted, and the fixture is rebalanced
  when a sequence leaves it negative; plus a balance-relative
  negative-balance test: the return drives it negative and the
  redemption is blocked at the hold (spec section 4/9 - the hold is the
  flow's entry point and its available gate).
- `loyalty-api/test/ledger/idempotency.spec.ts` — the four scenarios on an
  isolated fixture: re-sent earn (same txn, nothing inserted), rule edit
  plus re-run (one txn per campaign key), a worker crash mid-batch (the
  transaction rolls back; zero rows persist; the retry converges), and
  the same redemption retried (redeem alone on retry - the hold is
  CAPTURED by the first pass).
- `loyalty-api/test/ledger/lots.spec.ts` and `test/ledger/expiry.spec.ts`
  — on isolated fixtures: oldest-first with the lot_id tiebreak, a return
  consumes its own invoice lots first, held points survive every run
  while ACTIVE and expire in the run after release; the section 6 worked
  examples (500 Jan + 300 Mar, redeem 600 → 500 Jan + 100 Mar, the
  remaining 200 expire in the April run), and an OPENING_BALANCE lot
  expiring on its carried date.
- `loyalty-api/test/global-setup.ts` — the DEBT-012 teardown: after every
  vitest invocation the run's e2e-% tenants, their memberships and the
  tenant-scoped rows the app role may delete are removed (identities
  reached through memberships - shop_identity is platform-wide; failures
  are never silent). The ledger rows stay behind as documented append-only
  orphans.
- `loyalty-api/scripts/seed.ts` — ledger convergence for the pre-0003
  seeded tenants (forTenant, forMembership, the demo campaign and gotit
  accounts), policy-column convergence to the section 6 defaults (the
  +1-per-run settings creep), and the step 2 demo: EARN 500, hold+REDEEM
  200, EXPIRE for the run month, then stored-versus-rebuilt shop_points
  balances printed (equal=true).

## Execution log

- Task 1 (invariants + idempotency) and Task 2 (lots/expiry + hygiene +
  demo) DONE → PASS after the fix cycles below. fast-check was NOT
  installed (the plan fact said it was): reconciled by adding
  fast-check 4.10.2 as a devDependency.
- Deviation corrections recorded here (the ledger module's behavior was
  sharpened by the suites, exactly what this plan is for):
  1. **redeem no longer re-checks available** - the ACTIVE hold IS the
     reservation (spec section 9: HELD gates available at hold time;
     ISSUED converts it); re-checking balance-minus-held double-counted
     the redemption's own held points and rejected valid redemptions.
     The negative-balance gate is the hold, the flow's entry point
     (spec section 4). Applied in 02-02's ledger.service.ts and asserted
     in the suites.
  2. **toIsoDate uses local date parts** (L-010 hit 2): pg parses date
     columns at LOCAL midnight, so toISOString() shifted every stored
     expiry date one day back (UTC+7), silently moving expiry runs a day
     early. Applied in lots.ts; the expiry suite is the regression gate.
  3. **Hygiene teardown order fixed** - shop_identity is platform-wide
     (no tenant_id): identities are captured through memberships,
     memberships delete first, identities after; failures are never
     silent (console.warn).
- Fixture isolation (L-011): lots/expiry/idempotency run on throwaway
  e2e-ledger-* tenants; the crash test's key is run-unique; the
  invariants on the seeded fixture rebalance a drifted-negative balance.
- No skipped tasks. Deviations beyond the recorded corrections: none.

## Acceptance criteria

- **AC-1 PASS** — `pnpm test:ledger` green with LEDGER_RUNS=100 (twice
  consecutively); the property suite runs the real service against the
  compose database; after every sequence: postings sum to zero, the
  projection equals the rebuild, held equals ACTIVE holds (never
  spendable); negative sequences are accepted and the negative balance
  blocks the redemption at the hold.
- **AC-2 PASS** — the four idempotency scenarios green on an isolated
  fixture with run-unique keys where the assertion needs zero-before.
- **AC-3 PASS** — oldest-first with the lot_id tiebreak; own-line-first
  returns; held points survive runs while ACTIVE and expire after
  release; an OPENING_BALANCE lot expires on its carried date; a negative
  balance never expires (no open lots → the run writes nothing).
- **AC-4 PASS** — after a full run the e2e-% tenant count is 0 (DEBT-012
  discharged, row status done); the seed demo output shows rebuilt
  balances equal to stored (stored=300 rebuilt=300 equal=true).
- **Mutation probe PASS** — a deliberately unbalanced posting (earn's
  shop_points side +1) turned the invariants suite red with "ledger
  transaction ... does not sum to zero" (the deferred trigger), then the
  file was restored and the suite green again.

## Verification chain

`pnpm build` · `pnpm lint` 0 · `pnpm tsc --noEmit` 0 ·
`pnpm typecheck:tests` 0 · `pnpm test` 247/247 (24 files) ·
`pnpm test:ledger` 20/20 twice consecutively · e2e-% count 0 after the
run · `pnpm boot:smoke` ok · security guidance pass: no confirmed
findings.

## Deferred rows (view of the store)

- DEBT-012: discharged here (status done).
- DEBT-015 (L-007 experiment) still waits for the next gated migration.
- DEBT-002 before phase 3; DEBT-003 on design-partner-signed;
  DEBT-005/006 before phases 6-7; DEBT-007 before phases 6 and 9;
  DEBT-010 at the api.md review; DEBT-013 at spec review; DEBT-014 at the
  first CI run.

## Reflect and RSI

- reflect: 3 findings -> LEARNINGS L-010 validated (hit 2: pg date
  columns parse at local midnight; toIsoDate local-parts fix),
  L-011 candidate (append-only-safe fixtures: run-unique keys, isolated
  tenants, fixture rebalance), and L-006 hit 2 (silent catches hide
  hygiene failures - the teardown now warns); the redeem
  available-check correction is recorded in the execution log with its
  spec basis; no instruction edits proposed
- rsi: L-010 validated (experiment record extended at .paul/experiments/
  L-010.md with the hit-2 evidence); L-011 candidate with its evidence
  recorded inline (the isolated-fixture A/B ran within this plan's fix
  cycles - red on shared fixtures, green twice on isolated ones; record
  written afterwards at .paul/experiments/L-011.md by the rsi audit);
  older candidates L-006 and L-004 deferred -> DEBT-016, DEBT-017

## Phase 2 UNIFY (2026-11-14)

Reconciled at UNIFY over all three plans (02-01, 02-02, 02-03).

- **APPLY outputs:** all three SUMMARYs have a `## Reflect and RSI`
  section with a `reflect:` and an `rsi:` line. An rsi audit at UNIFY
  added the missing records: `.paul/experiments/L-011.md` written,
  `L-010.md` split into its two rounds with the validation reason
  corrected, limits notes on L-008 to L-010, and DEBT-016 (L-006) and
  DEBT-017 (L-004) for the older candidates no pass had routed.
- **Acceptance criteria:** 12 of 12 PASS (02-01: 3, 02-02: 4,
  02-03: 5). The roadmap goal holds: an EARN, REDEEM and EXPIRE sequence
  rebuilds to the stored balances (step 2 demo stored=300 rebuilt=300
  equal=true; `test:ledger` 20/20 twice).
- **Skill audit:** all required skills loaded or n/a. /poteto-mode,
  /architect, /nestjs-expert, /postgres-pro: yes per each plan's skills
  table (the APPLY transcript is not on disk, so the plan tables are the
  evidence). SUMMARY.md, /cstack-reflect, /rsi: yes (sections present).
  /awwwards-motion-study (unify) and /design-gate (unify): n/a, no UI and
  no motion spec in this phase. /reflect (unify): user-only in Claude
  Code; outcome recorded below.
- **Debt gate:** `debt.py --run-checks --gate phase-2-exit` exit 0. No
  row was discharged by UNIFY itself; DEBT-012 was discharged in 02-03.
  New rows: DEBT-016, DEBT-017 (trigger phase:03).
- **Deviations carried forward:** fast-check was absent despite the plan
  fact and was added in 02-03; the redeem available-check correction and
  the date normalization are in 02-02 and 02-03's execution logs.
- **/reflect:** pending the owner (type /reflect, or decline to record
  it as deferred).

## UNIFY (phase close, 2026-11-14)

- Preconditions verified against the repository (all artifacts on disk; the
  three SUMMARYs each carry the Reflect and RSI gate). Reflect panel run at
  phase scope (judgment, tooling and divergent lenses + synthesizer;
  serialized per L-004).
- Unify-time code correction (divergent lens finding, verified in code):
  expire() sized its plan from UNLOCKED reads - the one method that read
  mutable state before lockAccounts; a concurrent hold() could make a run
  consume held points while every other invariant stayed green. Fixed: the
  reads moved inside the lock window, and checkInvariants gained the
  held-points-still-exist identity (sum(remaining) >= ACTIVE holds). The
  new gate immediately caught 15 dangling ACTIVE holds (2421 points) on
  the seeded fixture - scar tissue of the old redeem double-count's
  committed transactions - repaired by releasing the holds and correcting
  the held projection. Re-verified: test:ledger 20/20, full suite 247/247,
  boot smoke ok.
- Scope correction: 02-02's "the module is proven" line softened - the
  earn/hold/redeem/refund/expire/adjust surface is proven; fundBudget,
  earnTopup and openingBalance have no service-level coverage (DEBT-018).
- Panel outcome: LEARNINGS +7 candidates (L-012..L-018), L-001 and L-011
  extended to 2 hits each, 2 experiment deferrals filed by the synthesizer
  (DEBT-016 L-006, DEBT-017 L-004, each with an L-0NN experiment record
  obligation); DECISIONS D-004 (aggregate held protection);
  DEBT-018 (phase-3 coverage suites, blocking phase-3-exit),
  DEBT-019 (partition horizon + orphan measurement, blocking phase-5-exit,
  check = the live horizon query), DEBT-020 (commit the phase 2
  deliverables - UNIFIED is not LANDED, the tree is uncommitted).
  rules: +0 (no cross-skill rule this phase), decisions: +1,
  learnings: +7 added, 2 bumped, 0 promoted, 0 removed;
  debt: +5 added (016..020), 2 discharged (011, 012).
- Pile-up check: 14 waiting + 1 open = 15 non-blocking-equivalent rows vs
  the budget of 12 - over budget; the next PLAN must schedule at least
  DEBT-002 (OQ11 defaults, owner) and DEBT-018 (coverage suites) and may
  not add new rows without discharging.
