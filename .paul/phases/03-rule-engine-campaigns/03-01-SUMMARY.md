# Plan 03-01 — SUMMARY

Phase: 03-rule-engine-campaigns · Plan: 01 · Applied: 2026-11-14

## What shipped

- `loyalty-api/migrations/0004_campaigns.sql` — the seven campaign tables
  (campaign, campaign_version, campaign_rule, exclusion_list,
  campaign_budget_change, campaign_earned, over_budget_line) column for
  column from schema.md 0004, with the partial indexes
  (campaign_active, over_budget_in_order), the approved-version
  immutability triggers (campaign_version rejects UPDATE once approved_at
  is set - the approval's NULL->value SET is the one UPDATE that passes;
  campaign_rule rows of an approved version refuse UPDATE and DELETE, and
  rows never move between versions), FORCE RLS on all seven, and the app
  grants per the plan's written assumption (INSERT/SELECT/UPDATE, no
  DELETE - the api.md surface has none).
- `loyalty-api/src/modules/campaigns/` — campaigns.service.ts (the state
  table as data: CAMPAIGN_TRANSITIONS verbatim from the spec; versions as
  new rows on edit; submit through the 0002 approval table with the
  PROPOSE audit payload; the approval hooks applyApprovedChange /
  applyRejectedChange called by staff.service's dispatch; resume follows
  the budget - BUDGET_EXHAUSTED while the budget account is empty, ACTIVE
  otherwise; applyInternalTrigger for the scheduler/budget triggers),
  conflict-check.ts (pure overlap warning: period AND scope, empty scope
  array = unrestricted, never a refusal), campaigns.controller.ts (the
  api.md section 7 routes with RolesGuard per caller kind; create 201,
  transitions 200), campaigns.module.ts.
- Wiring: run-modes registers CampaignsModule for api; identity.module
  imports CampaignsModule and staff.service dispatches
  CAMPAIGN_VERSION approvals to it (approve + reject); seed.ts constructs
  CampaignsService for the direct StaffService construction.

## Files modified beyond frontmatter

staff.service.ts and identity.module.ts (the approval dispatch requires
the hook - the same frontmatter imprecision class as 02-01), seed.ts (the
direct StaffService construction gains the campaigns argument).
staff.controller.ts: an @HttpCode(200) addition was REVERTED - the shipped
approvals routes return 201 and the phase 1 suites pin that; changing a
shipped contract is out of 03-01's scope (DEBT-010 owns api.md
reconciliation). The campaigns routes set 200 explicitly on transitions.

## Acceptance criteria

- **AC-1 PASS** - `pnpm lint:migrations` ran BEFORE the apply (L-007) and
  exits 0; migrate twice-clean; seven tables RLS-forced (probe = 7); the
  immutability probes: an approved version's UPDATE raises "campaign
  version ... is immutable once approved", an approved version's rule rows
  refuse UPDATE and DELETE ("campaign_rule rows of approved version ...
  are immutable"), an unapproved version's rules update freely.
- **AC-2 PASS** - the unit suite walks every legal edge (13 incl. the
  DRAFT edit edge) and refuses every unlisted pair; resume alone carries
  two targets and refuses without the budget decision; the e2e asserts
  INVALID_TRANSITION from PENDING_APPROVAL and from APPROVED-pause
  (spec-exact: only ACTIVE and BUDGET_EXHAUSTED pause), SELF_APPROVAL_FORBIDDEN
  (403) for the maker-cum-checker, ROLE_REQUIRED (403) for a non-checker,
  and REJECTED -> DRAFT with a new version on edit.
- **AC-3 PASS** - create 201/version 1/DRAFT; RULE_INVALID on an unknown
  rule kind; the list filters by status; the one view carries versions[]
  and overlaps[]; NOT_EDITABLE past DRAFT; submit returns approval_id +
  PENDING_APPROVAL; the checker's approve lands APPROVED with live_version
  2; pause/resume run over the internal scheduler stand-in; the over-budget
  queue reads empty with total_points 0.
- **AC-4 PASS** - the overlap unit suite (period AND scope, disjoint cases
  silent, empty scope = unrestricted, self-exclusion) plus the e2e
  never-overlaps-itself assertion.

## Verification chain

`pnpm lint:migrations` 0 (before apply) · `pnpm migrate` twice-clean ·
`pnpm build` · `pnpm lint` 0 · `pnpm tsc --noEmit` 0 ·
`pnpm typecheck:tests` 0 · `pnpm test` 268/268 (26 files) ·
`pnpm boot:smoke` ok · security guidance pass: no confirmed findings
(approval gates reused unchanged, immutability trigger verified, RLS on
all seven tables, every route guarded, SQL parameterized, audit rows ride
writeTenantAudit).

## Execution log

- Task 1 (migration): DONE → PASS. One probe-fixture fix (the NOT NULL
  scope column) in the probe script itself, then restructured into
  per-case transactions after the first ERROR aborted the cascade.
- Task 2 (module): DONE → PASS after the fix cycles below.
- Deviations:
  1. The DRAFT edit edge was missing from the transition table on first
     implementation (PUT draft on a DRAFT campaign raised
     INVALID_TRANSITION); the spec's REJECTED -> DRAFT edge made the
     omission visible. Fixed: DRAFT: { submit, edit: ['DRAFT'] }.
  2. Nest's POST default is 201; the transition routes (submit, pause,
     resume) set @HttpCode(200) explicitly. The shipped approvals routes
     KEEP their 201 (an @HttpCode change there was reverted - the phase 1
     suites pin it and the contract change belongs to DEBT-010's review).
  3. applyRejectedChange's audit actor was a string label; audit_record.
     actor_id is a uuid column (500 INTERNAL). Fixed to the checker's id.
  4. files_modified: + staff.service.ts, identity.module.ts, seed.ts
     (the dispatch wiring), staff.controller.ts net-unchanged.
- No skipped tasks; no new deferrals.

## Deferred rows (view of the store)

- DEBT-018 (coverage suites, blocking phase-3-exit), DEBT-016/017 (rsi
  experiments) are 03-03 obligations. DEBT-010/013/014/015/019/020 name
  other events or phases. DEBT-002 discharged at planning (D-005).

## Reflect and RSI

- reflect: 2 findings -> LEARNINGS L-019 (candidate: audit_record.actor_id
  is a uuid column - a string actor id 500s; always pass the real subject
  uuid) and L-011 hit 3 -> VALIDATED (the campaigns-list assertions broke
  on the shared seeded tenant's accumulated campaigns; filter assertions,
  not presence)
- rsi: no new candidate this plan (the two findings carry direct evidence
  and no before/after experiment adds information; DEBT-016/017 run in
  03-03)
