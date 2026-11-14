---
description: "The distributor invoice is the single source of points: each line earns once, Finance reconciles to the last point, and a new brand is configuration, not code"
type: Project
about: "loyalty-system"
---

# Loyalty System

## What This Is

A multi-tenant B2B SaaS platform the builder owns and sells to consumer goods
and pharma brands in Vietnam. A brand uses it to reward the shops that sell
its products: pharmacies, clinics and wholesalers (the HEC channel), and
grocery and convenience stores (the CG channel). Each brand is a separate
tenant. Greenfield: four code repositories are planned, none exist yet.

The core loop:

1. Trade Marketing sets up a campaign.
2. Distributors send yesterday's invoices each night.
3. Each invoice line becomes points exactly once, in an append-only
   double-entry ledger.
4. Shops see and spend their points the next morning.
5. Sales reps use each shop's points and targets to sell.

## Core Value

The distributor invoice is the single source of points. Each line is turned
into points once and only once, and the brand's Finance team can reconcile
the ledger to the last point. The same hub, ledger and rules serve every
brand, so adding a new brand is configuration, not new code.

## Current State

| Attribute | Value |
|-----------|-------|
| Type | Application (greenfield B2B SaaS) |
| Version | 0.0.0 |
| Status | Building: phases 1 and 2 of 10 complete (tenancy and identity; ledger) |
| Last Updated | 2026-11-14 |

## Requirements

### Core Features

Modules (spec sections 2 and 5 to 11):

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

### Validated (Shipped)

- Tenancy and identity: two tenants, one shop linked to both, tenant A
  cannot read tenant B (isolation suites, 53 tests); a maker cannot
  approve their own change. Phase 1.
- Ledger: double-entry postings, idempotency per type, holds, points lots
  oldest-first, expiry; rebuilt balances equal the stored ones
  (`test:ledger` property invariants, step 2 demo). Phase 2.

### Active (In Progress)

- Rule engine and campaigns (phase 3): cannot start until the owner
  confirms DEBT-002, the Open Question 11 defaults.

### Planned (Next)

The spec's 10-step build order (each phase ends when its suites pass and its
demo runs): 1 tenancy, identity, master data, approvals, audit; 2 ledger;
3 rule engine and campaigns; 4 nightly intake, returns, notifications;
5 e-voucher redemption and reconciliation; 6 shop app; 7 admin screens and
distributor portal; 8 physical gifts and other benefits; 9 SFA and rep app
(parallel, after phase 3); 10 tenant migration. See `.paul/ROADMAP.md`.

### Out of Scope

Non-goals (spec): consumer loyalty; payments or cash-out; replacing
distributor systems; real-time points; machine-learning suggestions; app
languages other than Vietnamese; brand-specific code.

Also out of scope unless a condition triggers them: a branded app as a paid
option (Alternative M, only if large brands make it a condition of signing)
and a Loyalty System marketing site (separate future work). `.paul/prd.md`
is retired: never read it.

## Target Users

**Primary:** Brands (consumer goods and pharma)
- Trade Marketing sets up campaigns under budget control
- Finance reconciles the ledger to the last point
- Adding a brand is configuration, not code

**Secondary:**
- Shops (pharmacies, clinics, wholesalers, grocery and convenience stores):
  earn and redeem points in one app
- Field sales reps: routes, check-in, offline orders, target gap (rep app)
- Distributor staff: portal uploads and processing reports
- Platform support: cases, adjustments, reconciliation, tenant migration

## Context

**Business Context:**

Goals (spec): prove one brand end to end (pilot: one channel, one region, 2
to 4 distributors, 500 to 1,000 shops); points are exact (daily
reconciliation difference of 0 points); points arrive by morning (a file
received by 02:00 is processed by 06:00, each distributor gets a processing
report); brands stay separate (isolation tests on every release); a new
brand is configuration, not code (target: 4 weeks from contract to the
first nightly batch); budgets cannot be overspent (alert at 80%,
BUDGET_EXHAUSTED at 100%); shops and reps use it (adoption targets per
brand).

Critical user journeys (CUJ 1 to 6): a shop earns points from an invoice; a
shop redeems an e-voucher and the partner times out; a partial return
removes a tier bonus; Trade Marketing launches a campaign under budget
control; a distributor carrying two brands sends one file; a rep visits a
shop while offline.

**Technical Context:**

- `.paul/PLANNING.md` is EGM-synced from the spec (regenerated after every
  concluded review; do not edit by hand). Where files differ, the spec wins.
- The original V3 plan is archived unchanged at
  `.paul/archive/PLANNING-v3-original.md` (also in git at `05847d4`); the
  spec replaced 13 of its decisions.
- Hosting is open (Open Question 8). The OpenDesign MCP was disconnected at
  the end of the design session; a design batch (DEBT-005) needs it
  reconnected with /mcp.

## Constraints

### Technical Constraints

- Tenant isolation through row-level security which fails closed, tested on
  every release; maker-checker on campaigns, budget raises, adjustments and
  the reward catalogue; phone numbers and voucher codes encrypted in their
  columns; an append-only audit log; a penetration test before the pilot.
- Performance (NFRs): API responses under 200 ms at p95; a redemption
  result, or PENDING, in under 3 s at p95; the nightly window runs from
  02:00 to 06:00; 99.9% availability per month; RPO 5 minutes or less, RTO
  1 hour or less.
- Points rules: points expire after 12 months, oldest first; calculated on
  the pre-tax price; grace period 7 days; a return deducts from the points
  actually posted; a partner timeout puts the redemption in PENDING with
  the points still held, refunded only when the partner confirms failure.
- Pinned stack majors per repository (see Tech Stack); a major upgrade
  needs review. The generated `openapi.json` must match `api.md`
  (`contract:check` with oasdiff). Coverage: 90% of branches in the core
  modules, 75% elsewhere; the run fails below them.
- The two Flutter apps share no code package other than `loyalty_tokens`.
- Owner UI rules (workspace rules, for every produced file): zero emoji; no
  em or en dash; never state an unmeasured number; no native `<select>`; no
  coloured border on one side only; eight states on every interactive
  element; mobile-first; WCAG 2.2 AA; a tenant's accent colour must pass
  the three contrast pairs in `tokens-map.md`.

### Business Constraints

- A pilot gate comes before any nationwide go-live (DEBT-004, ZO-1 and
  ZO-8).
- Plan and team size are open (Open Question 7); the brief estimates 8 to
  10 months with 12 people for this scope, against the original 14 weeks.
- Open Question 11 defaults (proposals) must be confirmed before phase 3
  (DEBT-002); ERP samples (Open Question 12) before the format adapters
  (DEBT-003); ZO-5 brand-switcher decision before phases 6 and 9
  (DEBT-007).

### Compliance Constraints

- Legal is an open decision (Open Question 9): Decree 13/2023 roles, data
  retention, promotion registration, exclusion list.

## Key Decisions

| Decision | Rationale | Date | Status |
|----------|-----------|------|--------|
| D1: one platform `shop_identity`, linked to a `shop_membership` per brand | A shop is one identity; brand scoping lives in membership | 2026-11-14 | Active |
| D2: one shared PostgreSQL 16 database with `tenant_id` and FORCE row-level security, which fails closed | One database, row-level isolation | 2026-11-14 | Active |
| D3: the ledger lives only in PostgreSQL, as double-entry postings | Balances reconcile to the invoices; no external ledger service | 2026-11-14 | Active |
| D4: the pg-boss queue; events are jobs created in the same transaction (no outbox, no BullMQ) | Jobs commit atomically with the change that caused them | 2026-11-14 | Active |
| D5: one shared shop app and one shared rep app, each with a brand switcher | Per-brand apps rejected on cost | 2026-11-14 | Active |
| D6: four repositories (`loyalty-api`, `loyalty-admin`, `loyalty-shop-app`, `loyalty-rep-app`) | Contract and tokens published at pinned versions | 2026-11-14 | Active |
| `.paul/PLANNING.md` is EGM-synced from the spec; the spec wins on any difference | Planning summary stays faithful to the reviewed design | 2026-11-14 | Active |
| Balance projection writes are read-modify-writes of absolutes under the ascending `ledger_account` row lock, not delta upserts | ON CONFLICT checks CHECK constraints against the proposed row (L-009); the lock order keeps it safe under concurrency | 2026-11-14 | Active |

## Success Metrics

Pilot exit (spec Verification Plan; proposals until the owner makes the
pilot-gate decision, DEBT-004):

| Metric | Target | Current | Status |
|--------|--------|---------|--------|
| Reconciliation difference | 0 points for two weeks in a row | - | Not started |
| E-voucher redemptions ISSUED | At least 99% within 24 hours over the last 14 pilot days | - | Not started |
| Restore drill | Passed | - | Not started |
| Penetration test | Every High and Critical finding fixed and retested | - | Not started |
| Nightly window | A file received by 02:00 is processed by 06:00 | - | Not started |
| New brand onboarding | 4 weeks from contract to the first nightly batch | - | Not started |
| Budget control | Alert at 80%; BUDGET_EXHAUSTED at 100% | - | Not started |

Release gates (all blocking): build; unit tests; lint and migration lint;
isolation; ledger; coverage (90% core branches, 75% elsewhere); end-to-end
tests including CUJ 1 to 6; load tests on staging; UI; migration.

## Tech Stack / Tools

| Layer | Technology | Notes |
|-------|------------|-------|
| `loyalty-api` | Node 22, NestJS 11, Kysely, pg-boss, Vitest | Redis only for rate limits and sessions |
| `loyalty-admin` | Next.js 16, React 19, Tailwind CSS 4, TanStack Query, Radix | Owns `design-tokens.json` |
| `loyalty-shop-app`, `loyalty-rep-app` | Flutter 3, Riverpod, go_router, dio; rep app adds drift | One shared app per surface (D5) |
| Database | PostgreSQL 16 | `tenant_id` + FORCE RLS, fails closed (D2) |
| Storage | Garage locally (dxflrs/garage v1.1.0), S3 via `@aws-sdk/client-s3` 3 | Local dev has no S3 Object Lock; the write-once bucket is enforced by the managed provider (Open Question 8; decision D-001) |
| Hosting | Open (Open Question 8) | Needs: container platform with three deployments (api, worker, scheduler); managed PostgreSQL with HA and a read replica; a write-once bucket |

## Specialized Flows

See: .paul/SPECIAL-FLOWS.md

Quick Reference:
- /poteto-mode, /architect, /cstack-reflect, /reflect: required pstack preset rows
- After APPLY of every plan, in order: plan SUMMARY.md, then /cstack-reflect, then /rsi (all required; plan is not done until all three ran)
- /nestjs-expert, /postgres-pro, /flutter-expert, /react-expert: required per domain
- /design-doctrine, /design-tokens, /design-component, /design-code, /a11y-audit, /design-gate, /design-taste-frontend: required uxui kit rows for UI work (phases 6 and 7)
- /sql-expert, /typescript-pro, /code-review, /security-review, /interrogate, /swarm, /technical-writing, /show-me-your-work, /paul-security: optional

## Links

| Resource | Location |
|----------|----------|
| Planning summary (PAUL's import) | .paul/PLANNING.md |
| Design spec (source of truth) | .paul/design/specs/loyalty-system.md |
| Endpoint contract | .paul/design/specs/loyalty-system/api.md |
| Column-level schema | .paul/design/specs/loyalty-system/schema.md |
| Token map | .paul/design/specs/loyalty-system/tokens-map.md |
| Drawn screens | .paul/design/opendesign/ |
| Review reports | .paul/design/reviews/loyalty-system/ |
| Original V3 plan (archived) | .paul/archive/PLANNING-v3-original.md |
| Deferred work | .paul/DEBT.toml |

---
*PROJECT.md - Updated when requirements or context change*
*Last updated: 2026-11-14 after Phase 2*
