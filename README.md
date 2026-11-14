# Loyalty System

A multi-tenant B2B SaaS platform sold to consumer goods and pharma brands in
Vietnam: a brand rewards the shops that sell its products, points come from
distributor invoices, each line earns once, and Finance reconciles the ledger
to the last point.

## Metadata

| Field | Value |
|---|---|
| Type | Application (greenfield B2B SaaS) |
| Status | Graduated 2026-11-14; PAUL initialized (milestone v0.1 Initial Release, 10 phases) |
| Plan of record | `.paul/PLANNING.md` (EGM-synced from the spec; the spec wins on any difference) |
| Design source of truth | `.paul/design/specs/loyalty-system.md` |
| Skill Loadout | `.paul/SPECIAL-FLOWS.md` (pstack preset, uxui kit preset, domain skills) |
| Quality Gates | Release gates, all blocking: build; unit tests; lint and migration lint; isolation; ledger; coverage (90% core branches, 75% elsewhere); end-to-end including CUJ 1 to 6; load tests on staging; UI; migration |

## Overview

The core loop:

1. Trade Marketing sets up a campaign.
2. Distributors send yesterday's invoices each night.
3. Each invoice line becomes points exactly once, in an append-only
   double-entry ledger.
4. Shops see and spend their points the next morning.
5. Sales reps use each shop's points and targets to sell.

Each brand is a separate tenant. Channels: pharmacies, clinics and
wholesalers (HEC), grocery and convenience stores (CG).

## Design Decisions

| Decision | Choice |
|---|---|
| D1 | One platform `shop_identity`, linked to a `shop_membership` per brand |
| D2 | One shared PostgreSQL 16 database with `tenant_id` and FORCE row-level security, which fails closed |
| D3 | The ledger lives only in PostgreSQL, as double-entry postings |
| D4 | The pg-boss queue; events are jobs created in the same transaction (no outbox, no BullMQ) |
| D5 | One shared shop app and one shared rep app, each with a brand switcher |
| D6 | Four repositories: `loyalty-api`, `loyalty-admin`, `loyalty-shop-app`, `loyalty-rep-app` |
| Plan of record | `.paul/PLANNING.md` is EGM-synced from the spec; the original V3 plan is archived at `.paul/archive/PLANNING-v3-original.md` |

## Modules

| Module | Covers |
|---|---|
| Tenancy and identity | One `shop_identity` linked to a `shop_membership` per brand (D1); staff roles; maker-checker |
| Campaigns (TMA) | Lifecycle, rule builder, simulation, budget control, approvals |
| Rule engine | Pure functions: the 7-step order, caps, tiers, returns |
| Ledger | Double-entry postings, idempotency per type, holds, points lots, expiry |
| Integration hub | SFTP and the batch API, splitting each file by tenant, customer mapping, processing reports |
| Redemption | E-vouchers (UrBox, Got It) through HOLD, ISSUING and PENDING; physical gifts; benefits |
| Field sales (SFA) | Routes, check-in within 50 m, offline orders, target gap |
| Notifications | SMS, Zalo ZNS, push notifications and the in-app inbox |
| Reporting | Four daily reconciliation checks, exports |
| Support and audit | Cases, adjustments, an append-only audit log |
| Tenant migration | Import, dry run, side-by-side run, cut-over |

## Critical User Journeys

1. A shop earns points from an invoice.
2. A shop redeems an e-voucher and the partner times out.
3. A partial return removes a tier bonus.
4. Trade Marketing launches a campaign under budget control.
5. A distributor that carries two brands sends one file.
6. A sales rep visits a shop while offline.

## Stack

| Repository | Stack |
|---|---|
| `loyalty-api` | Node 22, NestJS 11, Kysely, pg-boss, Vitest; Redis only for rate limits and sessions |
| `loyalty-admin` | Next.js 16, React 19, Tailwind CSS 4, TanStack Query, Radix; owns `design-tokens.json` |
| `loyalty-shop-app`, `loyalty-rep-app` | Flutter 3, Riverpod, go_router, dio; rep app adds drift |

Hosting is open (Open Question 8); the plan needs a container platform
running three deployments (api, worker, scheduler), managed PostgreSQL with
high availability and a read replica, and a write-once bucket.

## Architecture Notes

- Only `loyalty-api` defines data and behaviour; the admin never imports the
  rule engine (simulation goes through `POST /campaigns/{id}/simulate`).
- Admin and apps consume the contract and tokens at pinned versions.
- Each Flutter app generates its own Dart client from the pinned
  `openapi.json` (openapi-generator, `dart-dio`); the two apps share no code
  package other than `loyalty_tokens`.
- PostgreSQL roles: `schema_owner` (migrations only), `app` (no BYPASSRLS),
  `platform_ops` (BYPASSRLS, reached by a separate pool, never via SET ROLE).
- Every transaction runs `SELECT set_config('app.tenant_id', $1, true)`; a
  transaction without a tenant is refused outside `platformOps(...)`.
- Column-level DDL, roles and the RLS recipe: `.paul/design/specs/loyalty-system/schema.md`.
- Endpoints, error envelope and paging: `.paul/design/specs/loyalty-system/api.md`;
  the generated `openapi.json` must match it (`contract:check`, oasdiff).
- Tokens: merged `--ls-` prefix and the OKLCH tenant colour ladder in
  `.paul/design/specs/loyalty-system/tokens-map.md`; 31 drawn screens under
  `.paul/design/opendesign/` (shop 13, rep 6, admin and portal 12).

## Constraints

- Tenant isolation through RLS which fails closed, tested on every release;
  maker-checker on campaigns, budget raises, adjustments and the reward
  catalogue; phone numbers and voucher codes encrypted in their columns; an
  append-only audit log; a penetration test before the pilot.
- Performance: API under 200 ms at p95; a redemption result, or PENDING, in
  under 3 s at p95; the nightly window runs from 02:00 to 06:00; 99.9%
  availability per month; RPO 5 minutes or less, RTO 1 hour or less.
- Points rules: expiry after 12 months, oldest first; calculated on the
  pre-tax price; grace period 7 days; a return deducts from the points
  actually posted; a partner timeout puts the redemption in PENDING with the
  points still held, refunded only when the partner confirms failure.
- UI workspace rules: zero emoji; no em or en dash; never state an unmeasured
  number; no native `<select>`; no coloured border on one side only; eight
  states on every interactive element; mobile-first; WCAG 2.2 AA; a tenant's
  accent colour must pass the three contrast pairs in `tokens-map.md`.

## Implementation Phases

Mirrors the spec's build order; a phase ends when its suites pass and its
demo runs. Until phase 7, campaigns, settings and approvals are created
through the API with `scripts/seed.ts`.

| Phase | Name | Migrations | Demo |
|---|---|---|---|
| 1 | Tenancy, identity, master data, approvals, audit | 0001, 0002 | Tenant A cannot read tenant B's data |
| 2 | Ledger | 0003 | Rebuilt balances match the stored ones |
| 3 | Rule engine and campaigns | 0004 | A seeded campaign simulated over a sample period |
| 4 | Nightly intake, returns, notifications | 0005, part of 0008 | A CSV covering three brands posts points |
| 5 | E-voucher redemption and reconciliation | 0006, rest of 0008 | PENDING redemption; a clean 05:00 report |
| 6 | Shop app | none | All 13 drawn screens on a device |
| 7 | Admin screens and distributor portal | none | CUJ 4 end to end in the browser |
| 8 | Physical gifts and other benefits | none | A gift order to delivery confirmation |
| 9 | SFA and rep app (parallel, after phase 3) | 0007 | An offline order synced exactly once |
| 10 | Tenant migration | 0009 | Old-system export: dry run, posted, compared |

Gates: DEBT-002 (Open Question 11 defaults) before phase 3; DEBT-003 (ERP
samples) before phase 4; DEBT-005/006/007 before phases 6 and 9; DEBT-004 at
the pilot milestone. Tracked in `.paul/DEBT.toml`.

## Success Criteria

Pilot exit (proposals until the owner makes the pilot-gate decision,
DEBT-004): 0 points of reconciliation difference for two weeks in a row; at
least 99% of e-voucher redemptions in the last 14 pilot days end ISSUED
within 24 hours; a restore drill has passed; every High and Critical
penetration-test finding is fixed and retested.

Goals this measures (spec): one brand end to end (pilot: one channel, one
region, 2 to 4 distributors, 500 to 1,000 shops); points arrive by morning
(a file received by 02:00 is processed by 06:00); a new brand is
configuration, not code (target: 4 weeks from contract to the first nightly
batch); budgets cannot be overspent (alert at 80%, BUDGET_EXHAUSTED at
100%).

## Non-Goals

Consumer loyalty; payments or cash-out; replacing distributor systems;
real-time points; machine-learning suggestions; app languages other than
Vietnamese; brand-specific code.

## Open Decisions

| Item | Blocks |
|---|---|
| Q3: which brand is the design partner | Pilot |
| Q4: which system is being copied, and whether that is legally safe | Pilot |
| Q5: business model | Pricing |
| Q7: plan and team size | Roadmap dates |
| Q8: hosting platform and region | Infrastructure, staging, key service |
| Q9: legal (Decree 13/2023 roles, data retention, promotion registration, exclusion list) | Pilot |
| Q10: whether UrBox and Got It can look up a redemption by the client's reference | Phase 5 |
| Q11: default product rules and operating values (currently proposals) | Phase 3 (DEBT-002) |
| Q12: sample ERP exports (SAP, Lac Viet, Fast) | Adapters for formats other than CSV (DEBT-003) |
| Pilot-gate decision (ZO-1, ZO-8) | Pilot milestone (DEBT-004) |
| ZO-5: whether the brand switcher becomes a shared package | Phase 6 (DEBT-007) |

## References

| Resource | Location |
|---|---|
| Planning summary (PAUL's import) | `.paul/PLANNING.md` |
| Design spec (source of truth) | `.paul/design/specs/loyalty-system.md` |
| Endpoint contract | `.paul/design/specs/loyalty-system/api.md` |
| Column-level schema | `.paul/design/specs/loyalty-system/schema.md` |
| Token map | `.paul/design/specs/loyalty-system/tokens-map.md` |
| Drawn screens | `.paul/design/opendesign/` |
| Review reports | `.paul/design/reviews/loyalty-system/` |
| PAUL project brief | `.paul/PROJECT.md` |
| Phase structure | `.paul/ROADMAP.md` |
| Deferred work | `.paul/DEBT.toml` |
| Original V3 plan (archived) | `.paul/archive/PLANNING-v3-original.md` |
