<!-- EGM-SYNC
generated-from: .paul/design/specs/loyalty-system.md (EGM review Stages 5 to 9 concluded)
generated-on: 2026-11-14
rule: regenerated after every concluded EGM review (see ~/.agents/egm/docs/planning-sync.md).
      Do not edit by hand: change the spec, then re-run the sync.
previous-version: .paul/archive/PLANNING-2026-11-14-1150.md
original V3 plan: .paul/archive/PLANNING-v3-original.md (also in git at 05847d4)
-->

# Loyalty System: Planning Summary

This file is the plan PAUL reads (`/paul:init` imports it, and
`/paul:plan` can follow its links). It summarises the design spec. **Where
this file and the spec differ, the spec wins.** Every section names the spec
section that holds the detail.

## Sources of truth

| File | Holds |
|---|---|
| [design/specs/loyalty-system.md](design/specs/loyalty-system.md) | The design spec: goals, decisions D1 to D6, architecture (sections 1 to 15), alternatives, NFRs, the Detailed Implementation Plan and the Verification Plan |
| [design/specs/loyalty-system/api.md](design/specs/loyalty-system/api.md) | Every endpoint under `/v1`, the error envelope and paging, and the screen each endpoint serves |
| [design/specs/loyalty-system/schema.md](design/specs/loyalty-system/schema.md) | Column-level DDL for migrations 0001 to 0009, the roles and the RLS rule |
| [design/specs/loyalty-system/tokens-map.md](design/specs/loyalty-system/tokens-map.md) | Merged design tokens, the tenant colour ladder, and token delivery to the web and Flutter |
| [design/opendesign/](design/opendesign/) | 31 rendered screens (shop 13, rep 6, admin and portal 12), each folder with `DESIGN.md`, `tokens.json` and `tailwind.config.js` |
| [design/reviews/loyalty-system/](design/reviews/loyalty-system/) | EGM review reports, Stages 5 to 9 |
| [DEBT.toml](DEBT.toml) | Deferred items and owner decisions, each with a check |

Do not use `.paul/prd.md`: it is outdated and out of scope.

## Project

*   **Name:** Loyalty System.
*   **Type:** a multi-tenant B2B SaaS platform, built new (greenfield). Four
    code repositories are planned; none exist yet.
*   **Description:** a platform the builder owns and sells to consumer goods
    and pharma brands in Vietnam. A brand uses it to reward the shops that
    sell its products: pharmacies, clinics and wholesalers (the HEC channel),
    and grocery and convenience stores (the CG channel).
*   **The core loop:**
    1.  Trade Marketing sets up a campaign.
    2.  Distributors send yesterday's invoices each night.
    3.  Each invoice line becomes points exactly once, in an append-only
        double-entry ledger.
    4.  Shops see and spend their points the next morning.
    5.  Sales reps use each shop's points and targets to sell.

    Each brand is a separate tenant. (Spec: Overview.)
*   **Core value:** the distributor invoice is the single source of points.
    Each line is turned into points once and only once, and the brand's
    Finance team can reconcile the ledger to the last point. The same hub,
    ledger and rules serve every brand, so adding a new brand is
    configuration, not new code. (Spec: The Problem.)

## Requirements

**Goals** (spec: Goals):

1.  **Prove one brand end to end.** A pilot with one design partner: one
    channel, one region, 2 to 4 distributors and 500 to 1,000 shops.
2.  **Points are exact.** No invoice line earns points twice, and no
    redemption spends points twice. Daily reconciliation shows a difference
    of 0 points.
3.  **Points arrive by morning.** A file received by 02:00 is processed by
    06:00, and each distributor gets a processing report.
4.  **Brands stay separate.** Isolation tests run on every release.
5.  **A new brand is configuration, not code.** Target: 4 weeks from
    contract to the first nightly batch.
6.  **Budgets cannot be overspent.** Trade Marketing is alerted at 80%. At
    100% the campaign moves to BUDGET_EXHAUSTED, and the lines held back wait
    for the Checker's decision.
7.  **Shops and reps use it.** Adoption targets are set per brand.

**Modules** (spec: sections 2 and 5 to 11):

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

**Critical user journeys** (spec: CUJs):

1.  A shop earns points from an invoice.
2.  A shop redeems an e-voucher and the partner times out.
3.  A partial return removes a tier bonus.
4.  Trade Marketing launches a campaign under budget control.
5.  A distributor that carries two brands sends one file.
6.  A sales rep visits a shop while offline.

**Non-goals** (spec: Non-Goals): consumer loyalty, payments or cash-out,
replacing distributor systems, real-time points, machine-learning
suggestions, app languages other than Vietnamese, and brand-specific code.

## Tech stack

The owner made decisions D1 to D6 during the EGM draft (spec: Technical
Plan).

| Decision | Choice |
|---|---|
| D1 | One platform `shop_identity`, linked to a `shop_membership` per brand |
| D2 | One shared PostgreSQL 16 database with `tenant_id` and FORCE row-level security, which fails closed |
| D3 | The ledger lives only in PostgreSQL, as double-entry postings |
| D4 | The pg-boss queue; events are jobs created in the same transaction (no outbox, no BullMQ) |
| D5 | One shared shop app and one shared rep app, each with a brand switcher |
| D6 | Four repositories: `loyalty-api`, `loyalty-admin`, `loyalty-shop-app`, `loyalty-rep-app` |

**Pinned stack** (spec: Detailed Implementation Plan, "Pinned dependencies"):

| Repository | Stack |
|---|---|
| `loyalty-api` | Node 22, NestJS 11, Kysely, pg-boss, Vitest. Redis is used only for rate limits and sessions. |
| `loyalty-admin` | Next.js 16, React 19, Tailwind CSS 4, TanStack Query, Radix. It owns `design-tokens.json`. |
| `loyalty-shop-app`, `loyalty-rep-app` | Flutter 3, Riverpod, go_router, dio. The rep app adds drift. |

**Hosting:** open (Open Question 8). The plan needs:

*   a container platform running three deployments: api, worker and
    scheduler;
*   managed PostgreSQL with high availability and a read replica;
*   a write-once bucket.

## Constraints

*   **Security:**
    *   tenant isolation through row-level security, tested on every
        release;
    *   maker-checker on campaigns, budget raises, adjustments and the
        reward catalogue;
    *   phone numbers and voucher codes encrypted in their columns;
    *   an append-only audit log;
    *   a penetration test before the pilot.
*   **Performance** (spec: NFRs):
    *   API responses under 200 ms at p95;
    *   a redemption result, or PENDING, in under 3 s at p95;
    *   the nightly window runs from 02:00 to 06:00;
    *   99.9% availability per month;
    *   recovery point objective of 5 minutes or less, and recovery time
        objective of 1 hour or less.
*   **Points rules** (spec: sections 4 and 6 to 9):
    *   points expire after 12 months, oldest first;
    *   points are calculated on the pre-tax price;
    *   the grace period is 7 days;
    *   a return deducts from the points actually posted;
    *   a partner timeout puts the redemption in PENDING with the points
        still held, and points are refunded only when the partner confirms
        the failure.
*   **UI** (rules for this workspace):
    *   no emoji;
    *   no native `<select>`;
    *   no coloured border on one side only;
    *   eight states on every interactive element;
    *   mobile-first;
    *   WCAG 2.2 AA;
    *   a tenant's accent colour must pass the three contrast pairs in
        `tokens-map.md`.
*   **Plan and team:** open (Open Question 7). The brief estimates 8 to 10
    months with 12 people for this scope, against the original 14 weeks. A
    pilot gate comes before any nationwide go-live (Alternative T).

## Phases

These follow the spec's build order (Detailed Implementation Plan, "Build
order"). A phase ends when its suites pass and its demo runs. For each
phase, the spec's "Target Files" section lists the files to create and the
"Verification Plan" lists the gates.

| Phase | Name | Migrations | Must pass | Demo |
|---|---|---|---|---|
| 1 | Tenancy, identity, master data, approvals, audit | 0001, 0002 | Isolation tests (tenancy and identity); test that a maker cannot approve their own change | Two tenants; one shop linked to both; tenant A cannot read tenant B's data |
| 2 | Ledger | 0003 | `test:ledger` (invariants, idempotency, lots) | An EARN, REDEEM and EXPIRE sequence; rebuilt balances match the stored ones |
| 3 | Rule engine and campaigns | 0004 | Rule engine, budget, stacking, grace period and tier tests | A seeded campaign simulated over a sample period |
| 4 | Nightly intake, returns, notifications | 0005, part of 0008 | File split, returns, inbox and one-time-code limit tests | A CSV covering three brands posts points; a push notification and an inbox item arrive |
| 5 | E-voucher redemption and reconciliation | 0006, rest of 0008 | Redemption, PIN and reconciliation tests | A redemption against the fake partner, including PENDING; a clean 05:00 report |
| 6 | Shop app | none | Widget and golden tests; CUJ 2 integration test | All 13 drawn screens running on a device |
| 7 | Admin screens and distributor portal | none | Playwright, axe, contrast and responsive gates | CUJ 4 end to end in the browser |
| 8 | Physical gifts and other benefits | none | Gift order tests | A gift order through to delivery confirmation |
| 9 | SFA and rep app (runs in parallel, after phase 3) | 0007 | Field sync tests; CUJ 6 integration test | An order made offline is synced exactly once |
| 10 | Tenant migration | 0009 | Migration tests | A sample old-system export: dry run, posted, compared |

## Success criteria

**Pilot exit** (spec: Verification Plan). These values are proposals until
the owner makes the pilot-gate decision (DEBT-004):

*   0 points of reconciliation difference for two weeks in a row;
*   at least 99% of e-voucher redemptions in the last 14 pilot days end
    ISSUED within 24 hours;
*   a restore drill has passed;
*   every High and Critical penetration-test finding is fixed and retested.

**Release gates** (all blocking):

*   build;
*   unit tests;
*   lint and migration lint;
*   isolation;
*   ledger;
*   coverage: 90% of branches in the core modules, 75% elsewhere;
*   end-to-end tests, including CUJ 1 to 6;
*   load tests on staging;
*   UI;
*   migration.

## Open decisions

The full list is in the spec's Open Questions and in `DEBT.toml`.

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

## Changes from the original V3 plan

The original Vietnamese V3 plan is kept unchanged in
`.paul/archive/PLANNING-v3-original.md`. The spec replaced 13 of its
decisions; the full table is in the spec under "`.paul/PLANNING.md`
(Modify)". The main changes:

| V3 plan | Spec |
|---|---|
| BullMQ on a Redis cluster | pg-boss (D4) |
| Redis Redlock and Redis point holds | PostgreSQL row locks and `point_hold` rows |
| One `point_ledger` table | Double-entry postings (D3) |
| Pause at 100% of budget | BUDGET_EXHAUSTED |
| Pro-rata deduction for returns | Deduct from the points actually posted |
| Negative balance offset automatically | A negative balance blocks redemption, then a support case is opened |
| Refund after a 5-second partner timeout | PENDING after 2.5 seconds; refund only when the partner confirms the failure |
| Kubernetes at 5,000 RPS | Load targets taken from the NFR model |
| Nationwide go-live in week 14 | A pilot gate first |

---
**Graduated:** 2026-11-14
**Location:** C:/Users/Dell/project/reckitt (root project)
**README:** C:/Users/Dell/project/reckitt/README.md
