# Plan 03-03 — SUMMARY

Phase: 03-rule-engine-campaigns · Plan: 03 · Applied: 2026-11-14/15

## What shipped

- `loyalty-api/src/modules/campaigns/budget.service.ts` — budget
  enforcement per section 7: postCampaignEarn (the budget gate inside the
  ledger's own locks - the budget account's balance IS the remaining
  budget; a posting that would take it below zero is CUT to the remaining
  amount with the rest recorded in over_budget_line at its
  order_position, and the campaign exhausts), the 80/100 threshold
  events published on the same transaction (phase-3 caveat, DEBT-023: the
  events re-fire on every posting at or above the threshold - the true
  crossing state and the retry convergence are phase 4's, before the
  nightly job becomes the first caller), applyBudgetRaise (the budget change row at the next version,
  a BUDGET_FUND of the delta, then the WAITING/PARTLY_PAID lines paid as
  EARN_TOPUP in order_position order until the cap is used, the campaign
  reactivated only from BUDGET_EXHAUSTED), declineOverBudget, and the
  campaign_earned DAY/WEEK/MONTH counters keyed by the INVOICE date.
- `simulation.service.ts` — the real rule engine over a caller-supplied
  sample period (92-day cap, PERIOD_TOO_LONG), aggregating shops, lines,
  points_total, budget_used_pct (cap - remaining balance + points), by_rule
  and sample_explanations; the campaign's rules load from campaign_rule
  rows in position order; L-010's date normalization at the DB boundary.
- `campaigns.service.ts` — the version approval now provisions the
  campaign_budget account (forCampaign's first real caller), records the
  budget change at version 1 and posts the initial BUDGET_FUND under the
  approval id; the approval dispatch routes BUDGET_CHANGE raises to the
  budget service; submitBudgetRaise (the maker's side);
  applyInternalTriggerOn for the caller's transaction.
- Routes: budget-raise (TM Maker), simulate (Staff), over-budget decline
  (TM Checker). LedgerModule now exports EVENT_PUBLISHER, whose provider
  lazy-starts pg-boss on the first send.
- `test/campaigns/` (budget, simulation, stacking-grace-tier) wired into
  the new `pnpm test:campaign`; `test/ledger/fund-opening.spec.ts`
  (DEBT-018); the seed's step 3 demo (a converged approved campaign
  simulated over a sample period, printed next to the ledger demo).

## Acceptance criteria

- **AC-1 PASS** — the initial BUDGET_FUND posts issuer -cap /
  campaign_budget +cap with the change at version 1; a 600,000 posting
  against a 500,000 cap posts 500,000, records 100,000 WAITING, moves the
  campaign to BUDGET_EXHAUSTED and fires both threshold events.
- **AC-2 PASS** — the approved raise funds the 200,000 delta, pays the
  recorded line as EARN_TOPUP (points_paid 100,000, PAID), the campaign
  returns to ACTIVE; the decline marks the open lines DECLINED with the
  shop-visible reason.
- **AC-3 PASS** — the simulation aggregates the sample period through the
  real engine (187 points with the BAC multiplier and the SKU bonus);
  PERIOD_TOO_LONG past 92 days; the seed demo prints
  points_total=240 budget_used_pct=0% for the approved demo campaign.
- **AC-4 PASS (DEBT-018 discharged)** — fund-opening.spec.ts pins the
  collapse behaviors: a same-version fund retry with a corrected amount
  returns the original transaction and inserts nothing; the earnTopup
  retry converges on the topup key; a second batch row of the same
  membership returns the first transaction; a negative carry posts the
  reverse with no lot. Each documented as spec-verbatim key semantics.

## Verification chain

`pnpm build` · `pnpm lint` 0 · `pnpm tsc --noEmit` 0 ·
`pnpm typecheck:tests` 0 · `pnpm test` 296/296 (31 files) ·
`pnpm test:ledger` green · `pnpm test:campaign` 46/46 · `pnpm boot:smoke`
ok · security guidance pass: no confirmed findings (the budget gate reads
inside the lock window, the payout is order-deterministic, all routes
guarded, the audit rows carry real uuid actors).

## Execution log

- Task 1 (budget service): DONE → PASS after the fix cycles: the budget
  account's balance IS the remaining budget (an inverted used/balance read
  posted uncut); the raise's aggregate+correlated subquery was rewritten
  as two queries; writeBudgetAudit's hand-rolled insert had 7 columns and
  6 expressions (now the kernel's writeTenantAudit); the over-budget
  line's id and the earn's source_line_id were two different uuids (one
  identity now, so the EARN_TOPUP finds its original); the reactivate
  fires only from BUDGET_EXHAUSTED (the state table refused it from
  APPROVED - correct).
- Task 2 (simulation + suites + demo): DONE → PASS after: L-010 hit 3
  (the simulation passed raw pg Date objects into the engine's string
  comparisons - normalized at the boundary); the approval CHECK names the
  raise kind BUDGET_CHANGE (my CAMPAIGN_BUDGET_RAISE was rejected by the
  0002 constraint - the spec's vocabulary wins); the campaigns e2e caught
  **the api mode publishing LedgerPosted through a pg-boss whose schema
  does not exist until a worker starts** - the publisher now lazy-starts
  the boss on the first send, the e2e harness provisions the schema +
  app grants as schema_owner in globalSetup, and the deployment-order
  constraint is DEBT-021 (blocking phase-5-exit). A package.json
  round-trip destroyed the manifest mid-apply - restored from commit
  c43c049 and the script re-added.
- files modified beyond frontmatter: ledger.module.ts (the export +
  lazy start), ledger/accounts.ts (forCampaign implemented - the seam's
  caller arrived), identity.module.ts, staff.controller.ts (net
  unchanged), api-boundary.ts (the 500 filter now logs its cause - L-006),
  test/ledger/harness.ts (fixture staff + the query-error logger),
  test/modules/ledger-accounts.spec.ts (forCampaign asserts provisioning).
- DEBT-016's experiment ran (the wired-gate audit: 6 of 6 fixes gated,
  .paul/experiments/L-006.md; L-006 validated). DEBT-017 stays armed
  (03-03 delegated no work; the experiment needs a delegating plan).

## Route caveats (phase 4 fences)

- The HTTP simulate route serves zeros until phase 4 wires the
  read-replica staged_line read: the handler passes no samples by design
  (the demo path is service-direct); its role guard also ships as Staff
  while api.md says TM Maker + Checker - both ride DEBT-010's api.md
  review.
- The over-budget payout and the budget gate assume the phase 4 caller
  contract in DECISIONS D-006; the retry convergence fence is DEBT-023,
  the return integration fence is DEBT-022.

## Deferred rows (view of the store)

- DEBT-018 discharged here; DEBT-016 discharged (the audit passed);
  DEBT-021 filed (the pgboss deployment ordering, blocking
  phase-5-exit). DEBT-017 (delegate serialization) still armed. DEBT-010/
  013/014/015/019 name other events or phases.

## Reflect and RSI

- reflect: 3 findings -> the budget-balance semantics and the BUDGET_CHANGE
  kind are pinned by the suites (the encoded form); L-010 hit 3 (the pg
  Date boundary again - simulation normalized; the row already validates
  on hits); the pgboss deployment-order gap -> DEBT-021 (an artifact/tech
  row with a check); no instruction edits proposed
- rsi: DEBT-016's experiment ran and passed (L-006 validated,
  .paul/experiments/L-006.md); DEBT-017 remains armed (no delegated work
  in phase 3 to experiment on); no new candidate needs a before/after
