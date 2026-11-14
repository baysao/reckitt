# Plan 03-02 — SUMMARY

Phase: 03-rule-engine-campaigns · Plan: 02 · Applied: 2026-11-14

## What shipped

- `loyalty-api/src/modules/rule-engine/types.ts` — the spec's types
  verbatim: the six Rule kinds, CampaignVersion, EvaluateInput,
  LineResult, Explanation, CapWindow, plus Tier (the confirmed D-005
  ladder's codes) and StagedLine (the canonical fields evaluation needs;
  0005's staged_line maps onto it in phase 4). Written assumptions in the
  docblock: exclusion lists are the caller's step-1 duty (the legal list
  cannot be overridden; the caller drops excluded SKUs/shops first);
  stacking is resolved by the caller (it sees both campaigns'
  first_started_at) - the engine's stackable flag and NOT_ELIGIBLE_RULE
  are its vocabulary.
- `evaluate.ts` — the 7-step order: window+grace (ends_on + grace_days)
  and scope eligibility; base points (FIXED_RATE per line, SKU_BONUS per
  unit, TIERED_SPEND and COMBO_BONUS at invoice level); the tier
  multiplier from tierOnInvoiceDate; the CAP window consumed SEQUENTIALLY
  in the caller's line order (section 7's fixed order) - the first lines
  take what remains, later lines are CAPPED with capApplied; per-line
  round-down; invoice-level points allocated by value.
- `allocate.ts` — the rounding-remainder allocator: per line floor by
  pre-tax share, the remainder to the largest amount, lowest line number
  on a tie, sum invariant exact.
- `recalculate-return.ts` — section 8: re-evaluate the remaining invoice
  on the SAME version, deduction = posted - recalculated - already
  deducted, clamped to [0, posted] (a capped line is never charged back
  for points it did not receive).
- `test/modules/rule-engine.spec.ts` — 16 tests: every rule kind, the
  section 6 worked examples (grace 05/12-in/08/12-out, Vang x1.2 200->240),
  the cap's sequential consumption, the remainder property (fast-check,
  200 runs), CUJ 3's tier-bonus removal, and the capped-line rule.

## Acceptance criteria

- **AC-1 PASS** — every rule kind and the 7-step order per section 6, with
  the Explanation (ruleIds, baseAmount, basePoints, multiplier, capApplied,
  numbered steps) on every result; statuses EARNED / NOT_ELIGIBLE_RULE /
  CAPPED; stacking resolution recorded as the caller's duty (written
  assumption above).
- **AC-2 PASS** — the remainder property holds for any integer total and
  line set (sum == total, 200 runs); the tie case and the largest-amount
  case asserted exactly; returns reverse the STORED per-line points
  (recalculate-return never re-rounds).
- **AC-3 PASS** — the deduction formula with its clamps, CUJ 3 (250 of 300
  deducted when the return drops the invoice under the tier), and the
  capped-line rule (0 deducted from 40 posted).

## Verification chain

`pnpm build` · `pnpm lint` 0 · `pnpm tsc --noEmit` 0 ·
`pnpm typecheck:tests` 0 · `pnpm test` 284/284 (27 files) ·
**mutation probe PASS**: reversing the allocator's tie order turned the
remainder property red (suite exit 1), restored green (16/16) ·
security guidance: the module is calculation-only (no I/O, no Nest, no
environment reads) - no trust surface.

## Execution log

- Task 1: DONE → PASS after the fix cycles: the cap originally cut every
  line against the same remaining (a per-line, not sequential, cap) -
  rewritten to consume the caller's fixed order; the allocator's readonly
  entry type blocked the remainder accumulation (interface point made
  mutable); the multiplier test fixture omitted the TIER_MULTIPLIER rule
  (the engine correctly applied x1) - fixture fixed, not the engine.
- Deviations: the evaluate docblock records the two written assumptions
  (exclusions and stacking are the caller's step-1 duties, because the
  spec's verbatim EvaluateInput carries neither). No skipped tasks.

## Deferred rows (view of the store)

- DEBT-018 (coverage suites, blocking phase-3-exit), DEBT-016/017 (rsi
  experiments) are 03-03 obligations. Others name other events.

## Reflect and RSI

- reflect: 1 finding -> the cap's sequential-consumption rewrite is the
  plan's own qualify loop (the test suite caught a per-line cap where
  section 7 demands an ordered pass); no durable new row (the behavior is
  pinned by the suite, which is the encoded form - L-006's principle);
  no instruction edits proposed
- rsi: no candidate (the mutation probe is the experiment, run green)
