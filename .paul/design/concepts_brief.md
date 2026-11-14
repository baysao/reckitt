# Loyalty System: Multi-Brand Trade Promotion and Retailer Loyalty Platform

* **Author:** Vu Tran
* **Date:** 2026-11-14
* **Revision:** 2. Updated after the owner decided: own product with no named customer, multi-brand, and the full platform in the first release.
* **Source plan:** `.paul/PLANNING.md` (PRD V3, with brand names removed). This brief is based on that file only.
* **Review method:** six independent reviewers (design critic, reuse and accuracy auditor, YAGNI architect, naive reader, implementation readiness, document structure), each reading only `PLANNING.md`, with no shared context. Revision 2 applies the owner's decisions to their findings. The reviewers have not been re-run.

## Overview

Loyalty System is a platform the builder owns and sells to consumer goods and pharma brands in Vietnam. A brand uses it to run trade promotions for the shops that sell its products, and to reward those shops with points. The platform is not built for one customer: each brand is a tenant, with its own data, rules, budgets and reward partners.

It has six parts, all in the first release:

1. **Campaign management (TMA):** a brand's Trade Marketing staff create campaigns and point rules. A second person approves each campaign before it goes live.
2. **Field sales app (SFA):** sales reps plan routes, check in by GPS at shops, take orders, and see each shop's points.
3. **Distributor invoice hub:** each night, distributors (NPPs) send the previous day's sales and return invoices from their own accounting systems (SAP, Lac Viet, Fast). The hub reads them and passes them on.
4. **Points engine and ledger:** turns invoice lines into points using the campaign rules, and records every change in a ledger that is only ever added to, never edited.
5. **Rewards:** shops spend points on e-vouchers (through UrBox and Got It), physical products delivered by the distributor, or other benefits (training, tier upgrades, insurance).
6. **Apps:** a Flutter app for shops, a Flutter app for sales reps, and a React web admin for brand and distributor staff.

The design target from the plan is two retail channels (HEC pharmacies and clinics, CG grocery and convenience stores) and more than 30,000 shops. The plan's estimate is 463 man-days, 12 people and 14 weeks, and the owner has said these are not fixed limits.

## Owner decisions (revision 2)

| Topic | Decision | What changes in the brief |
|---|---|---|
| Customer and IP | No named customer. The builder builds and owns its own product | The IP finding is resolved. Every customer-specific term is removed from the plan and brief. A new risk is added: no customer has confirmed demand (finding 1) |
| Tenancy | Multi-brand from the start | The tenancy finding becomes a firm requirement (finding 2) |
| Scope | Full platform, all six parts, in the first release | The reviewers' smaller first release moves to Alternatives Weighed as rejected. Effort and sequencing findings are updated (findings 9 and 10) |

## Analysis

Findings are listed most serious first. The first paragraph of each finding says what is wrong.

### 1. The full platform is being built with no customer to test it against

The owner's decisions remove the only real source of requirements. The plan's numbers came from one brand's network:

* the two channels
* 30,000 shops
* 5,000 requests per second
* the six reward types
* the HEC training rewards

Without that brand, every one of these is a guess. Building six modules for an unnamed buyer is the riskiest combination of the three decisions. Each part can be built to a guessed shape and then need rework when the first real brand arrives with its own distributors, rules and reward partners.

The plan also says it copies an existing system that works, but does not name that system. Section 3.2 is titled "Newspage SFA", which looks like the name of an existing field sales product.

**Strongest counter-argument to the owner's direction:** the reviewers' combined view was "copy the core, not the breadth". Every distributor-based brand needs the core: invoice intake with returns, a duplicate-proof ledger, campaign rules with approval, and a voucher adapter. SFA and the three reward types differ by brand, so building them before a brand signs means building to a guess.

**What to do, within the full-platform decision:**

* Sign at least one design partner brand before Sprint 2, even at low or no cost, so real distributor files and real rules drive the build.
* Name the system being copied, and check that copying its design is legally safe.
* State three things Loyalty System does that the incumbent and local vendors do not, for example:
  * one distributor hub shared by several brands
  * lower onboarding cost per brand
  * better data quality checks
* Replace the technical-only targets in section 1.2 with business measures per tenant: shop sign-up rate, share of points redeemed, extra sales, and onboarding time for a new brand.
* Define the pricing model: licence, per shop, or per transaction.

### 2. Multi-brand must be designed into every table from day 1

All six reviewers raised this before the owner decided, and it is now a firm requirement.

The plan is single-tenant throughout:

* The ledger (F-COR-02) has no tenant column.
* The duplicate-prevention hash (F-COR-03) has no tenant.
* The roles (4.1) and fixed channels (HEC/CG) belong to one brand.
* SKU codes are "the brand's standard code" (F-ERP-01).

In Vietnam, one pharmacy sells several competing brands, and one distributor often carries several brands. Shop codes, distributor codes and invoice numbers will collide across tenants unless the tenant is part of every key. Competing brands will ask for proof that their data is kept apart.

**What to do:**

* **Tenant column everywhere.** Add `tenant_id` to every table, unique key, duplicate-prevention key, queue name, cache key and log record. Enforce the separation with PostgreSQL row-level security, and consider an encryption key per tenant.
* **A tenant configuration module (new, "module 0").** It holds each brand's:
  * channels and shop types
  * tier ladder
  * point value and expiry
  * reward catalogue and partners
  * legal exclusion lists
  * SMS sender name
  * branding
* **A multi-brand distributor hub.** A distributor's file may contain several brands' products. Read it once, split the lines by tenant SKU list, and never store lines for a brand that is not a tenant.
* **Per-tenant contracts.** Each brand gets its own voucher partner contract and prepaid balance, and its own reconciliation.
* **Three decisions to make before design (open questions 1 and 2):**
  * **Shop identity.** Is a shop one account shared across brands? That means one login and an easy sign-up, but a risk of one brand seeing another's data. Or is it a separate account per brand?
  * **Deployment model.** Will brands share one deployment, or will some need their own (dedicated) deployment?
  * **Field reps.** Can one sales rep serve several brands? Many distributor reps do.

### 3. The redemption flow can lose money

All six reviewers flagged parts of F-RED-01.

* **Holds can vanish.** Points held during a redemption live only in Redis. If Redis restarts or fails over, the hold is lost and the same points can be spent twice.
* **A timeout is not a failure.** After a 5-second partner timeout, the plan refunds the points. But the partner may have issued the voucher anyway, so the shop keeps both the voucher and the points.
* **The numbers conflict.** The 5-second timeout is longer than the 3-second response target in section 1.2.

**What to do:**

* Store holds in PostgreSQL, in the same transaction that locks the shop's balance row.
* Send the partner a unique request ID with every call.
* Treat a timeout as "unknown" and settle it by asking the partner for the order status. Refund only when the partner confirms failure.
* Reconcile with each partner daily, per tenant.
* Before Sprint 5, confirm that UrBox and Got It accept a client request ID and offer a status lookup. Nobody has checked this yet.

### 4. The duplicate-prevention design will pay points twice or drop real entries

The hash in F-COR-03 has these flaws:

* **It includes `rule_id`.** If a rule is edited and the nightly file is re-run, the same line earns again.
* **It joins fields with "-".** Codes can contain "-", so two different invoices can give the same string.
* **Some transactions have no invoice.** Redemptions, expiry and refunds cannot use the formula.
* **Repeat returns collide.** A second partial return on the same line produces the same hash and is ignored.
* **Corrected invoices are blocked.** A distributor that re-sends a corrected invoice has no way through.
* **`npp_code` is in the hash but not the table.** It is part of the hash but is not a column in the ledger.
* **There is no tenant.** Two brands can collide.

**What to do:**

* Define the key separately for each transaction type, always starting with `tenant_id`.
* Base earning keys on the source document line: distributor, invoice series and number, line, and type.
* Store the rule and its version as data, not as part of the key.
* For returns, key on the return document.
* Decide how corrected invoices are handled.
* Consider a composite unique constraint on readable columns instead of a hash, so on-call staff can see what was blocked.

### 5. Other ledger and rule-engine gaps

* **Redlock is not safe for correctness.** Redlock is the Redis multi-node lock in F-COR-03. The PostgreSQL unique constraint plus a per-shop row lock is enough, so drop Redlock.
* **The batch breaks `balance_after`.** Storing the running balance on every row needs writes for one shop to happen in order, while the batch runs workers in parallel. Lock per shop in PostgreSQL.
* **The cap is checked before the points exist.** The rule engine checks the B6 cap (step 3) before calculating points (step 4). Calculate first, then cut to the cap.
* **Rule codes have gaps.** B5 does not exist, and B6 is used but never defined.
* **The budget cap can be overspent.** Parallel workers can all pass the 100% check at once. Reserve budget in a single atomic step, or apply the cap in one ordered pass per campaign.
* **Partial returns can be gamed.** A pro-rata deduction on partial returns (B4) is wrong for tiered and combo rules: a shop can buy enough for a bonus tier, return part, and keep most of the bonus. On a return, recalculate the points for what is left of the order.
* **Transaction types are missing.** The list has no manual adjustment, hold, or release.
* **Basic data rules are unstated:**
  * the money type
  * the rounding rule
  * the time zone of `invoice_date`
  * whether prices include tax
* **Lifecycles are undefined.** Campaigns, redemptions and physical gift orders have no states or transitions.
* **Append-only is only promised.** Make it a rule in the database: remove UPDATE and DELETE rights and add a trigger.
* **The audit store contradicts itself.** A "read-only database" (4.2) cannot accept audit records. Use write-once storage.

### 6. No migration path for brands that already run a loyalty programme

When a brand moves from another system, its shops bring balances, tiers and unused vouchers. The plan does not cover this at all. The reviewers called it the place where copies of working systems usually fail.

**What to do:** build a reusable tenant onboarding toolkit:

* an import of opening balances as ledger entries
* a side-by-side run with daily reconciliation against the old system
* a rollback plan, with the old system kept as the record of truth until sign-off
* a pilot of one channel and one region with 2 to 4 distributors before each brand goes national

### 7. SFA and rewards add the most scope, and the most per-brand variation

The owner chose to keep SFA and all reward types. These parts carry the most risk:

* **SFA order write-back.** F-SFA-02 writes orders into each distributor's accounting system. That is a write connection per accounting system, and it is the largest hidden piece of work. In a multi-brand setting, one distributor may receive orders for several brands from one rep.
* **Offline field work.** F-SFA-01 never says what works offline or how conflicts are resolved.
* **Three kinds of reward:**
  * **Physical gifts** need stock tracking per distributor, a delivery status flow, rep sign-off, and settlement with the distributor. The plan describes the flow twice (F-ERP-03 and F-RED-02) and has the shop sign "on the SFA app", which shops cannot access.
  * **Insurance rewards** need a licensed insurer.
  * **Buying a tier with points** weakens tiers as an earned status.

**What to do:**

* Keep all three, but put each behind an adapter or module boundary. That way each brand can switch features on or off in tenant settings.
* Build them in this order: e-vouchers, then physical gifts, then other benefits.
* Write the offline scope for SFA: which actions work offline, and how conflicts are resolved.

### 8. Infrastructure is sized for load nobody has shown

Section 1.2 commits to:

* 5,000 requests per second
* multi-zone Kubernetes
* a Redis cluster
* automatic scaling

Most of the load is a nightly batch. With several tenants, the real risks are different:

* **The 02:00 to 06:00 window.** Many distributors' files must be processed in it.
* **Late and malformed files.** The plan sets no policy for them.
* **Noisy neighbours.** One brand's large batch can delay another's.

**What to do:**

* Size from modelled invoice lines per day per tenant.
* Set per-tenant queue limits.
* Start with managed PostgreSQL with high availability, one app deployment and workers.
* Track infrastructure cost per tenant.
* Load-test a modelled spike, for example a push notification to every shop of a large tenant, instead of a fixed requests-per-second figure.

**Technical notes from the reuse auditor:**

* BullMQ's feature for processing one shop's jobs in order ("groups") is only in the paid Pro version.
* On Redis Cluster, BullMQ needs a special queue prefix.
* Node.js is not "multi-threaded" in the way section 1.2 implies.

### 9. The effort estimate is far too low for the chosen scope

The plan's arithmetic does not add up:

* **Capacity.** 12 people over 14 weeks is about 840 working days, against 463 budgeted.
* **Front end.** 120 days must cover two Flutter apps (one offline) and a web admin.
* **Distributors.** Connecting each distributor's accounting system is not costed.

The readiness reviewer estimated the single-brand full platform at 900 to 1,300 man-days:

| Area | Man-days |
|---|---|
| Backend | 300 to 450 |
| Field sales app | 80 to 120 |
| Shop app | 60 to 90 |
| Web admin | 80 to 120 |
| Quality assurance | 120 to 180 |
| DevOps | 60 to 90 |
| Business analysis, product ownership and design | 80 to 120 |

Multi-brand adds work the reviewer did not cost:

* the tenant configuration module
* row-level security and isolation testing
* per-tenant partner, SMS and billing setup
* the onboarding and migration toolkit

My own rough guess, not measured, is a further 15 to 25%. At 12 people, that means roughly 8 to 10 months, not 14 weeks.

The plan has no:

* product owner or business analyst to settle the product rules (finding 11)
* designer
* integration lead for distributor onboarding

### 10. The build order is backwards

The sprint plan is:

* Sprint 2: campaigns
* Sprint 3: field app
* Sprint 4: invoice intake
* Sprint 6: shop app

But no points exist until invoices are read, and invoices cannot be credited until shop codes are mapped. The plan says shop codes come "from the SFA system", which does not exist yet. Each distributor has its own code for the same shop.

**Recommended order:**

1. Tenant configuration, master data and code mapping, and login.
2. Ledger and rule engine.
3. Nightly invoice intake and returns.
4. E-voucher rewards.
5. Shop app.
6. Admin.
7. Physical gifts and other benefits.

Run SFA as a parallel track from Sprint 3 with its own team, because it depends on master data but nothing in the loyalty loop depends on it.

### 11. Product rules that block Sprints 1 and 2

These are now per-tenant settings, but the platform still needs:

* the full list of rule types and their order of evaluation
* defaults
* limits

Before the rule engine can be coded, decide and write worked examples for:

* point value in VND
* expiry policy, including whether the oldest points expire first
* how shops qualify for and lose a tier
* the B6 cap values
* whether two campaigns can reward the same invoice line
* whether prices are taken before or after tax
* returns, combos and caps

Without a design partner brand (finding 1), these have to be designed as configurable options with sensible defaults.

### 12. External items with long lead times

None of these appear in the plan. Start them in week 1, because they apply to the platform and again to each new tenant:

* connecting each accounting system (SAP, Lac Viet, Fast), built once per system rather than per distributor
* UrBox and Got It contracts, test environments and prepaid deposits
* SMS sender name registration with mobile networks (per brand)
* developer accounts with Apple and Google under the builder's company (Apple needs a D-U-N-S number), and a decision on one shared app or one app per brand
* a personal data impact assessment under Decree 13/2023
* registration of promotions with the provincial Department of Industry and Trade (per brand, per campaign)
* data hosting location, since AWS and Azure regions are outside Vietnam

### 13. Document structure

* **Product, design and delivery are mixed.** Split them into:
  * a product PRD
  * design documents per module
  * integration specifications (the distributor file format and the partner adapter contract)
  * a delivery plan
* **Areas that are used but never defined.** Add these as features with IDs:
  * tenant configuration
  * master data
  * shop sign-up and identity checks
  * tiers and expiry
  * notifications
  * customer support with disputes and manual adjustments
  * reporting
* **Rules and requirements.** Keep a single rule registry (B1 to Bn) with inputs, order and owner. Give every requirement an ID and testable acceptance criteria.
* **Roles.** The role table lets "Trade Marketing" both create and approve campaigns, which breaks the two-person rule in F-TMA-03. The Finance approver is missing. Roles must also be scoped per tenant, with a separate platform operator role.
* **Partners.** Put voucher partners and accounting systems behind adapter interfaces.
* **Formatting.** The document starts at heading level 3. Its four tables are pasted comma-separated text. Sub-bullets are flattened, and export characters remain (`\_`, `\-`).
* **Glossary.** Add one for NPP, POSM, D-1, GT/MT, Lac Viet, Fast and "0đ order". Consider an English version, because buyers outside Vietnam are possible.

### 14. Monitoring

Nothing traces an invoice line through to its ledger entry, voucher and notification. Carry one correlation ID and the tenant ID through every step. Alert per tenant on:

* a late batch
* failed jobs piling up
* partner errors
* reconciliation mismatches

### Reuse candidates (from the reuse auditor)

Each needs evaluation before adoption.

| Need | Candidates |
|---|---|
| Ledger with two-step holds | TigerBeetle (pending, post and void transfers map onto hold, capture and release); Formance Ledger |
| Rule evaluation | json-rules-engine; GoRules ZEN decision tables |
| State machines | XState or a table-driven state machine |
| SFTP intake | SFTPGo; AWS Transfer Family |
| File parsing | csv-parse; ExcelJS |
| Offline storage in Flutter | Drift (SQLite); PowerSync |
| Audit trail | pgaudit; S3 Object Lock |
| Tracing | OpenTelemetry |

## Goals vs. Non-Goals

* **In-Scope Goals (owner decision: full platform):**
  * Multi-brand foundation: tenant configuration, tenant isolation, and per-tenant roles, partners and reporting.
  * All six parts of `PLANNING.md`:
    * campaign management
    * SFA with offline work and order write-back
    * the distributor invoice hub over SFTP and REST, with returns
    * the points engine and append-only ledger
    * e-vouchers from two partners, physical gifts and other benefits
    * the shop app, the field app and the web admin
  * The correctness fixes in findings 3 to 5.
  * The tenant onboarding and migration toolkit (finding 6).
* **Out-of-Scope Non-Goals:**
  * consumer (end-customer) loyalty
  * payments, wallets or cashing out points
  * replacing distributors' own accounting or stock systems
  * real-time per-invoice points (the nightly batch stays)
  * AI-based order suggestions
  * languages other than Vietnamese in the apps

## Alternatives Weighed

| Option | Status | Reason |
|---|---|---|
| Buy an existing loyalty or field sales product | Rejected by the owner | The goal is a business that owns its product |
| Build for one named customer and hand over the code | Rejected by the owner | It leaves nothing to sell. The owner builds its own product |
| Single-tenant now, add brands later | Rejected by the owner and reviewers | Adding a tenant column to a live append-only ledger later means rewriting it |
| Smaller first release: ledger, invoice intake, campaigns, one voucher partner, shop app and admin; SFA and two reward types deferred | Rejected by the owner | The owner wants the full platform. The reviewers' reason for proposing it (effort 2 to 3 times the budget, SFA and rewards vary most by brand) still stands and is tracked in findings 1, 7 and 9 |
| Integrate an existing field sales tool ("Newspage") instead of building SFA | Rejected by the owner's full-platform decision | SFA is built. Whether "Newspage" names an existing product still needs checking (finding 1) |
| Point holds in Redis | Rejected by reviewers | A Redis restart loses holds and allows double spending |
| Redis Redlock for ledger correctness | Rejected by reviewers | Not safe for correctness. The PostgreSQL constraint and row lock are enough |
| Nationwide go-live in week 14 | Rejected by reviewers | No pilot, no side-by-side run, no rollback |
| Fixed 5,000 requests-per-second target on Kubernetes and Redis Cluster | Rejected by reviewers | Not supported by any measured load. Size per tenant instead |
| Pro-rata deduction for all partial returns | Rejected by reviewers | Lets shops keep tier and combo bonuses after returning goods |
| Shared deployment with row-level security vs a dedicated deployment per brand | Open | Shared is cheaper. Competing brands may require dedicated deployments |
| A separate ledger store (TigerBeetle) vs PostgreSQL only | Open | TigerBeetle matches the hold flow. It adds a second data store that must meet long-term financial retention |
| BullMQ on Redis vs a PostgreSQL-backed queue (pg-boss, Graphile Worker) | Open | A PostgreSQL queue keeps Redis off the money path. BullMQ's in-order processing per shop is a paid feature |

## Key Decisions & Staging for Next Steps

**Decided:**

1. Build, not buy. The builder owns the product, Loyalty System, with no named customer.
2. Multi-brand from the start.
3. The full platform (all six parts) is the first release.
4. The product is modelled on a system that already exists and works.
5. The budget, team size and timeline are estimates, not fixed limits.

**Must be decided before `/egm-draft`:**

1. **Shop identity across brands.** One shared shop account, or one per brand?
2. **Deployment model.** Shared deployment with row-level security, dedicated deployment per brand, or both as options?
3. **Design partner.** Will a first brand be signed before Sprint 2 to supply real distributor files and rules? If not, who decides the defaults for the product rules in finding 11?
4. **The system being copied.** Which system is it, is copying its design legally safe, and what will Loyalty System do better?
5. **Business model.** Who is the buyer, what is the pricing unit, and what success measures apply per tenant?
6. **Apps per brand.** Does each brand get its own branded app in the stores, or is there one shared Loyalty System app?
7. **Re-baselined plan.** Is the team and timeline re-planned to match the full multi-brand scope (finding 9)?

**Carried forward into the design document:**

* tenant column and row-level security everywhere
* a tenant configuration module
* durable holds in PostgreSQL
* timeouts treated as "unknown", with a status check and daily reconciliation
* duplicate-prevention keys redefined per transaction type
* a per-shop row lock, with Redlock dropped
* points calculated before caps are applied
* atomic budget reservation
* recalculation on returns
* defined states for campaigns, redemptions and gift orders
* append-only enforced in the database
* adapters for voucher partners and accounting systems
* correlation and tenant IDs in all monitoring
* the corrected build order, with SFA on a parallel track
* the document split into PRD, design, integration specs and delivery plan
