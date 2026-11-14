# Plan 02-01 — SUMMARY

Phase: 02-ledger · Plan: 01 · Applied: 2026-11-14

## What shipped

- `loyalty-api/migrations/0003_ledger.sql` — the seven ledger tables
  (ledger_account, ledger_transaction, ledger_posting partitioned by
  month, account_balance, point_hold, point_lot, point_lot_consumption),
  column for column from schema.md section 0003; `check_txn_balanced()` as
  a deferred constraint trigger on every partition; `reject_change()`
  append-only triggers on the transaction and posting tables (cloned to
  partitions); four monthly partitions (y2026m11 → y2027m02) created by a
  DO block from the migration date; FORCE row level security on all seven
  tables and all four partitions; the app grant table exactly, plus the
  two DEBT-011 platform_ops SELECT grant lines documented in the header.
- `loyalty-api/src/modules/ledger/accounts.ts` — ensureAccount (ON
  CONFLICT (tenant_id, account_type, owner_ref) DO NOTHING over the
  caller's open transaction) and the four provisioning intents: forTenant
  (issuer/expired/adjustment/migration, owner_ref 'tenant'),
  forMembership (shop_points:{membership_id}), forProvider
  (redeemed:{provider}), forCampaign (phase 3 seam, refuses with an error
  until campaigns lands - no fake provisioning).
- `loyalty-api/src/modules/ledger/ledger.module.ts` — the ledger module
  home (CommonModule import; providers and run-modes registration arrive
  with plan 02-02).
- `loyalty-api/src/modules/tenancy/tenancy.service.ts` — the plan 01-03
  provisioning stub is filled: createTenant's tenant transaction now runs
  `forTenant(trx, tenantId)`; the stub method and its seam comment are
  removed.
- `loyalty-api/src/modules/identity/linking.service.ts` — both membership
  creation sites (selfRegister, openNoMatchLinkRequest) provision
  shop_points in the same transaction as the membership insert.
- `loyalty-api/src/modules/master-data/imports/membership-import.service.ts`
  — the BRAND_IMPORT membership insert provisions shop_points likewise.
- `loyalty-api/src/modules/tenancy/tenant-settings.service.ts` —
  applyApprovedChange provisions `redeemed:{provider}` for every newly
  enabled partner in the checker's transaction and records
  `providers_provisioned` in the APPROVE audit detail.
- `loyalty-api/test/modules/ledger-accounts.spec.ts` — six unit tests over
  the recording executor seam.

## Files modified

Frontmatter listed `identity/shop-identity.service.ts`, but the membership
INSERT seams live in `linking.service.ts` (identity module, two sites) and
`membership-import.service.ts` (master-data); `shop-identity.service.ts`
holds only session flows and was not touched. A frontmatter imprecision,
not a scope change - the task action named "the membership-creation seam
in identity", and the seams are where the inserts live.

## Acceptance criteria

- **AC-1 PASS** — `pnpm migrate` twice-clean (second: "No migrations to
  run!"); seven tables RLS-forced; four partitions
  (ledger_posting_y2026m11/12, y2027m01/02) each carrying the balanced
  constraint trigger plus the cloned no_change trigger and its own RLS
  policy; probes: UPDATE ledger_transaction → "ledger_transaction is
  append-only", UPDATE via the parent → "ledger_posting_y2026m11 is
  append-only", unbalanced pair in one transaction → COMMIT fails with
  "ledger transaction ... does not sum to zero" and zero rows persist;
  `pnpm lint:migrations` exit 0.
- **AC-2 PASS** — createTenant provisions the four tenant accounts inside
  its transaction; membership creation provisions shop_points at all three
  insert sites; the provider switch provisions redeemed per newly added
  partner; repeat-call idempotency proven two ways: unit level (the
  conflict-safe statement shape) and live DB level (as the app role under
  RLS: INSERT 0 1 then INSERT 0 0); the tenancy stub is filled and its
  seam comment removed.
- **AC-3 PASS** — app holds exactly the schema.md grant table's rights
  (UPDATE(remaining) only on point_lot); the two platform_ops SELECT lines
  exist with the deviation note in the migration header;
  `grep -rE 'GRANT SELECT ON (platform_audit_record|staff_user) TO
  platform_ops' migrations/ | wc -l` returns 2 (DEBT-011 discharged, row
  status done).

## Verification chain

`pnpm migrate` (twice) · `pnpm lint:migrations` 0 issues · `pnpm build` ·
`pnpm lint` exit 0 · `pnpm tsc --noEmit` · `pnpm typecheck:tests` exit 0 ·
`pnpm test` 214/214 (18 files) · `pnpm boot:smoke` ok · DEBT-011 grep 2 ·
security guidance pass: no confirmed findings.

## Execution log

- Task 1 (Migration 0003): DONE → qualify PASS after one fix cycle. The
  first apply used plain CREATE TABLE; squawk's prefer-robust-stmts then
  failed 13 findings against the repo's IF NOT EXISTS convention. Reset
  the dev DB to pre-0003 (drop objects, delete the pgmigrations row),
  fixed the file, re-applied, re-verified. L-007 filed (lint before
  apply), DEBT-015 tracks its experiment.
- Task 2 (Provisioning): DONE → qualify PASS after one fix cycle. The
  first recording stub (plain object) failed 5 of 6 tests because
  service-level sql`` compiles against the trx (needs getExecutor); fixed
  with a DummyDriver Kysely and a patched executeQuery (L-008, validated
  via .paul/experiments/L-008.md).
- Deviations: none beyond the frontmatter correction above. No skipped
  tasks, no new deferrals beyond DEBT-015 (a reflect/RSI deferral, not a
  plan task).

## Deferred rows (view of the store)

- DEBT-015 (new, non-blocking, experiment): lint-first sequencing
  experiment on the next gated migration; check = the L-007 experiment
  record exists.
- DEBT-011: discharged here (status done).
- Still owned elsewhere: DEBT-002 before phase 3; DEBT-005/006 before
  phases 6-7; DEBT-007 before phases 6 and 9; DEBT-010 at the api.md
  review; DEBT-012 in plan 02-03; DEBT-013 at spec review; DEBT-014 at the
  first CI run.

## Reflect and RSI

- reflect: 2 findings -> LEARNINGS L-007 (candidate, lint before apply on
  gated migrations) and L-008 (validated, recording trx stub shape);
  no DECISIONS entries; no instruction edits proposed (skills/workflows
  untouched; approval would be required and nothing here warrants it)
- rsi: L-008 validated (.paul/experiments/L-008.md, before/after run in
  this plan's task 2); L-007 deferred -> DEBT-015 (no runnable comparison
  arm in this plan; experiment needs the next gated migration)

## Next-phase readiness

Ready for plan 02-02 (ledger service core): accounts exist and provision
idempotently; the schema's triggers, partitions and grants are live; the
kernel contract and the L-008 stub pattern are in place. fast-check is
NOT installed despite plan 02-03's fact saying it is - 02-03 must add it
(pnpm add -D fast-check) or reconcile the fact.
