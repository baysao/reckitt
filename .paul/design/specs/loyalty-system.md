# Loyalty System: Multi-Brand Trade Promotion and Retailer Loyalty Platform

*   **Author:** Vu Tran
*   **Status:** Proposed
*   **Date:** 2026-11-14
*   **Predecessor:** [concepts brief, revision 2](../concepts_brief.md) (this document replaces the RFC copy previously published at this path)
*   **Source plan:** [.paul/PLANNING.md](../../PLANNING.md)
*   **Visual references:** [reference board](../reference-board-loyalty-system.md), [Linear taste file](../taste/linear.app.md)

--------------------------------------------------------------------------------

## Overview

Loyalty System is a platform the builder owns and sells to consumer goods and
pharma brands in Vietnam. A brand uses it to reward the shops that sell its
products: pharmacies, clinics and wholesalers (the HEC channel), and grocery
and convenience stores (the CG channel).

The loop is:

1.  The brand's Trade Marketing team sets up a campaign: which products, which
    shops, how many points, and the budget.
2.  Every night, the brand's distributors (NPPs) send yesterday's sales and
    return invoices.
3.  The platform turns each invoice line into points and writes them to a
    ledger that is only ever added to.
4.  Shop owners see their points the next morning and spend them on
    e-vouchers, physical products, or other benefits.
5.  The brand's sales reps visit shops, take orders, and use each shop's
    points and targets to sell.

Each brand is a separate tenant: its shops, distributors, campaigns, budgets,
reward partners and data are kept apart from every other brand on the
platform.

The first release covers all six parts: campaign management (TMA), field sales
app (SFA), distributor invoice hub, points engine and ledger, rewards, and the
apps (shop app, sales rep app, web admin).

## The Problem

Brands in Vietnam pay shops for selling their products through trade
promotions, but they mostly cannot see or control that money in real time.
Distributors send invoices in their own formats from their own accounting
systems (SAP, Lac Viet, Fast). Campaigns are calculated in spreadsheets.
Shops do not know how many points they have or why. Budgets are checked after
the money is spent.

That describes the general market. This document has no data from a specific
brand: the builder has no named customer, and the plan copies an existing
system that already works. The problem statement is therefore a hypothesis
about the market, not evidence from a customer. The first goal below exists to
test it.

The platform's answer is to make the distributor invoice the single source of
points. Each invoice line is matched to a shop and a campaign, turned into
points once and only once, and recorded in a ledger that a brand's Finance
team can reconcile to the last point. The shop sees the same record. The sales
rep sees it too, together with what the shop still needs to reach its next
target.

What makes it a product, not a one-off project, is that the same distributor
hub, ledger and rules serve every brand. A distributor that carries five brands
sends one file. The platform splits it by brand, and onboarding a new brand is
mostly configuration, not new code.

**What is weak about this framing:**

*   **No customer has confirmed the problem.** The plan says the system it
    copies "already works". So for at least one brand, the problem is already
    solved, and switching to this platform costs that brand effort and risk.
*   **Distributors have no reason to comply.** Data quality is the deciding
    risk, and nothing in this document gives a distributor a reason to send
    clean files on time. The brand's contract with the distributor has to
    supply that, and this platform cannot.

## Goals

1.  **Prove one brand end to end.** Sign at least one design partner brand
    before Sprint 2. Run a pilot with that brand covering:
    *   one channel and one region;
    *   2 to 4 distributors;
    *   500 to 1,000 shops.

    The pilot passes when:
    *   two consecutive weeks of nightly batches reconcile to 0 points of
        difference between the ledger and the valid invoices;
    *   at least 99% of e-voucher redemptions succeed.
2.  **Points are exact.**
    *   No invoice line ever earns points twice, including when a file is
        re-sent, a rule is edited and the file is re-run, or a worker crashes
        halfway.
    *   No redemption spends the same points twice.
    *   Daily reconciliation per brand shows 0 points of difference.
3.  **Points arrive by morning.** Every distributor file received by 02:00 is
    processed by 06:00. Each distributor gets a report saying what was
    accepted, what was rejected, and why.
4.  **Brands stay separate.** A user, API call, file or report from one brand
    can never read or change another brand's data. Automated isolation tests
    prove this on every release.
5.  **A new brand is configuration, not code.** Onboarding the second brand
    must need no code change for:
    *   channels and shop types;
    *   point value;
    *   expiry;
    *   tiers;
    *   rules;
    *   reward catalogue;
    *   partners;
    *   branding.

    Target time: 4 weeks from contract to first nightly batch. This is an
    assumption to check with the pilot.
6.  **Budgets cannot be overspent.** A campaign never issues more points than
    its budget cap.
    *   The campaign's Trade Marketing Checker is alerted at 80%.
    *   At 100% the campaign moves to BUDGET_EXHAUSTED and new points stop.
    *   Lines that would have earned after that point are kept for the
        Checker to decide on (section 7).
7.  **Shops and reps use it.** For each brand, three months after launch:
    *   at least 50% of target shops have an active account;
    *   at least 60% of those shops earn points each month;
    *   at least 90% of rep visits are checked in on the planned route.

    These targets are guesses until a design partner gives a baseline.

## Non-Goals

*   **Consumer loyalty.** The end customer who buys from the shop is out of
    scope. This platform rewards shops, not their customers.
*   **Payments.** No wallets, no cash-out of points, no bank transfers. These
    would put the platform under payment regulation.
*   **Replacing distributor systems.** The platform does not replace a
    distributor's own accounting, stock or delivery systems. It reads their
    invoices and sends them orders, nothing more.
*   **Real-time points per invoice.** Points arrive in a nightly batch. A
    real-time feed depends on distributor systems that mostly cannot provide
    it.
*   **AI order suggestions.** Sales reps get rule-based suggestions (products
    missing from a combo, products with an active bonus). There is no machine
    learning model.
*   **Languages other than Vietnamese in the apps.** The admin and the
    documents may have English versions later. The shop and rep apps are
    Vietnamese only.
*   **Brand-specific code.** No tenant gets its own branch, fork or custom
    module. Anything a brand needs that configuration cannot express goes into
    the product roadmap for every tenant, or is declined.

## Open Questions

Questions 1, 2 and 6 from the brainstorm were answered while drafting the
Technical Plan: decisions D1, D2 and D5. The rest are still open.

*   **Question 3: Design partner.** Which brand is the pilot, and will it sign
    before Sprint 2? If none, who sets the default product rules?
*   **Question 4: The system being copied.** Which system is it, is copying its
    design legally safe, and what will Loyalty System do better?
*   **Question 5: Business model.** Who pays (brand or distributor), and what
    is the pricing unit (licence, per shop, per transaction)?
*   **Question 7: Plan and team.** The brief estimates 8 to 10 months with 12
    people for this scope, against the original 14 weeks. Which is planned?
*   **Question 8: Hosting platform and region.** AWS, Azure or a Vietnamese
    cloud (Viettel, FPT, VNPT). This depends on whether Vietnamese law
    requires the data to stay in the country.
*   **Question 9: Legal.** Several items need a legal answer:
    *   Platform and brand roles as data controllers under Decree 13/2023.
    *   Retention period for ledger and audit records.
    *   Whether points-based promotions must be registered with the provincial
        Department of Industry and Trade.
    *   Which SKUs must be on each tenant's legal exclusion list (for example
        infant formula under Decree 100/2014).
*   **Question 10: Voucher partner APIs.** Do UrBox and Got It accept a
    client-supplied reference and offer a status lookup by that reference?
    Real-time redemption (section 9) depends on it.
*   **Question 11: Default product rules.** Section 6 sets defaults for:
    *   expiry (12 months, oldest first);
    *   tier thresholds and multipliers;
    *   stacking between campaigns;
    *   price basis;
    *   the grace period.

    The owner, or a design partner, must confirm or replace each one before
    build step 3 (rule engine and campaigns).

    The Detailed Implementation Plan adds operating defaults under the same
    question: the tenant policy values and platform constants in the
    `src/modules/tenancy/` entry (daily redemption limit, negative-balance
    days, unmapped retention, return age limit, price tolerance, one-time
    code limits, PIN lockout, GPS accuracy, alert thresholds), the PENDING
    lookup schedule in the redemption entry, and the 4-week default
    side-by-side period for tenant migration. The owner confirmed every
    default unchanged on 2026-11-14 (DECISIONS D-005): the section 6
    product rules and the operating values above are confirmed facts, not
    proposals.
*   **Question 12: Distributor and benefit formats.** Which ERP export does
    each design-partner distributor use (SAP, Lac Viet, Fast or other), and
    can each supply one sample export and a field map? The same is needed
    for each benefit provider. The pilot accepts only the canonical CSV and
    the batch API; the other adapters are not built until this is answered.

## Critical User Journeys (CUJs)

### CUJ 1: A shop earns points from a distributor invoice

*   **Given**:
    *   Brand A has an active campaign of 1 point per 10,000 VND on SKU group X
        in Ho Chi Minh City.
    *   Pharmacy P is mapped to distributor D's customer code.
*   **When**:
    *   D sends yesterday's invoices at 01:30.
    *   They include a 2,000,000 VND line for SKU group X sold to P.
*   **Then**:
    *   By 06:00 the ledger holds one EARN entry of 200 points for P under
        Brand A, linked to that invoice line, the campaign and the rule version.
    *   P's balance rises by 200, and P receives a notification.
    *   D's processing report lists the line as accepted.
    *   If D re-sends the same file at 03:00, the ledger does not change.

### CUJ 2: A shop redeems an e-voucher and the partner times out

*   **Given**: Pharmacy P has 5,000 available points with Brand A.
*   **When**:
    *   P chooses a 200,000 VND voucher costing 2,000 points and confirms with
        a PIN.
    *   The voucher partner does not answer within the time limit.
*   **Then**:
    *   2,000 points are held, so P sees 3,000 available and cannot spend the
        held points elsewhere.
    *   The app says the voucher is being processed and a notification will
        follow.
    *   The platform asks the partner for the order status:
        *   if the voucher was issued, the hold becomes a REDEEM entry and the
            code appears in P's wallet;
        *   if the partner confirms failure, the hold is released and P's 5,000
            points are available again.
    *   P never gets both the voucher and the points back.

### CUJ 3: A partial return removes a tier bonus

*   **Given**:
    *   Brand A's campaign gives 120 points for an invoice of 1,000,000 VND or
        more, and 50 points for 500,000 VND or more.
    *   Grocery G earned 120 points on a 1,000,000 VND invoice.
*   **When**: The distributor sends a return of 600,000 VND against that
    invoice.
*   **Then**:
    *   The platform recalculates the remaining 400,000 VND, which is below
        both tiers.
    *   It writes a RETURN_DEDUCTION of 120 points, not the pro-rata 72.
    *   If G's balance goes below zero, G cannot redeem until later earnings
        bring it back above zero.

### CUJ 4: Trade Marketing launches a campaign under budget control

*   **Given**: Maker M and Checker C are Brand A users with separate roles.
*   **When**:
    *   M creates a campaign with a 1,000,000 point budget, runs a simulation
        on last month's invoices, and submits it.
    *   C reviews the simulation result and approves.
*   **Then**:
    *   The campaign goes live at its start date.
    *   C is alerted when 800,000 points have been issued.
    *   When the budget is used up, the campaign moves to BUDGET_EXHAUSTED and
        issues no new points.
    *   Every later eligible line is recorded in `over_budget_line` with the
        points it would have earned.
    *   C either raises the cap, which pays those lines as EARN_TOPUP in the
        recorded order, or declines them.
    *   M cannot approve their own campaign.

### CUJ 5: A distributor that carries two brands sends one file

*   **Given**: Distributor D carries Brand A and Brand B, both tenants.
*   **When**: D sends one nightly file containing lines for both brands and
    for a third brand that is not a tenant.
*   **Then**:
    *   Brand A's lines go only to Brand A's ledger, and Brand B's only to
        Brand B's.
    *   The third brand's lines are discarded and not stored.
    *   Neither brand's users can see the other's lines or totals.
    *   D's report shows accepted counts per brand.

### CUJ 6: A sales rep visits a shop

*   **Given**:
    *   Rep R has pharmacy P on today's route.
    *   P is 250,000 VND short of a campaign target.
*   **When**: R arrives, checks in within 50 metres, and opens P's page.
*   **Then**:
    *   R sees P's balance, tier and the target gap (section 6): "Còn
        250.000 ₫ doanh số để nhận thêm 1.000 điểm".
    *   R sees the products that would close the gap.
    *   R takes an order, which is sent to P's distributor.
    *   If R has no signal, the order is saved on the phone and sent once, with
        no duplicates, when the signal returns.

## Technical Plan (Architecture)

### Owner decisions recorded in this section

| # | Decision | Chosen | Date |
|---|---|---|---|
| D1 | Shop identity across brands | One platform shop account, linked to a separate membership per brand | 2026-11-14 |
| D2 | Deployment model | One shared deployment and one shared PostgreSQL database, separated by `tenant_id` and row-level security | 2026-11-14 |
| D3 | Where the ledger lives | PostgreSQL only: double-entry tables, balance projection, holds, all in one transaction | 2026-11-14 |
| D4 | Background job queue | PostgreSQL-backed queue (pg-boss), jobs created in the same transaction as their data | 2026-11-14 |
| D5 | Apps per brand | One shared shop app and one shared rep app, with a brand switcher | 2026-11-14 |
| D6 | Repository layout | Four repositories, one per deployable (`loyalty-api`, `loyalty-admin`, `loyalty-shop-app`, `loyalty-rep-app`); rule engine only in the API; shared API contract as generated clients | 2026-11-14 |

Taken together, D2, D3 and D4 put every piece of money state in one
PostgreSQL database. That buys simple, transactional correctness. The cost is
that this database becomes the single point of failure and the single point
of contention for every brand. Most of what follows exists to manage that
cost.

### 1. System shape

```text
 Shop app (Flutter)   Rep app (Flutter, offline)   Web admin + distributor portal (Next.js)
        \                     |                                /
         \                    |                               /
          +------------- API gateway (TLS, WAF, rate limits) -+
                              |
                 +------------+-------------+
                 |     NestJS application    |   one codebase, run as 3 deployments:
                 |  (modular monolith)       |   api, worker, scheduler
                 +------------+-------------+
                              |
        +---------------------+----------------------+-------------------+
        |                     |                      |                   |
  PostgreSQL 16 (HA)     Redis (cache,         Object storage        Outbound adapters
  - platform tables      rate limit,           (raw D-1 files,       - UrBox, Got It
  - tenant tables (RLS)  sessions only;        POSM photos,          - distributor ERP
  - ledger               nothing needed        audit archive,          order APIs
  - pg-boss queue        for correctness)      write-once bucket)    - SMS / Zalo ZNS, FCM
        ^
        |
  Inbound: SFTP (per distributor folder) and REST batch API -> raw file stored -> parse job
```

*   **Three deployments, one codebase.**
    *   `api` serves the apps and the admin.
    *   `worker` runs pg-boss jobs.
    *   `scheduler` starts nightly windows, reconciliation, expiry and the
        05:00 deadline check.

    Each deployment scales on its own.
*   **Hosting platform and region are open (Open Question 8).** The design
    needs only these: managed PostgreSQL with high availability and
    point-in-time recovery, a container runtime, object storage with
    write-once locking, and a managed Redis. Whether that is AWS, Azure or a
    Vietnamese cloud depends on the data-residency answer from legal.

### 2. Modules and what each owns

Modules talk to each other through in-process interfaces and domain events.
An event is a pg-boss job created inside the same database transaction as the
change that causes it. pg-boss stores its jobs in PostgreSQL, so an event
exists only if that transaction committed, and no separate outbox table is
needed. No module reads another module's tables directly.

| Module | Owns (tables / state machines) | Publishes | Consumes |
|---|---|---|---|
| Tenancy | tenants, tenant settings (channels, outlet types, point value, expiry, tiers, branding, partner choice, legal exclusion list) | TenantConfigChanged | |
| Identity | platform shop identities, staff users, sessions, roles per tenant, consent records | ShopLinked, ShopUnlinked | |
| Master Data | per-tenant shop memberships, distributors, SKUs, SKU-to-tenant ownership, distributor customer-code mapping, territories, routes | MappingAdded | ShopLinked |
| Campaigns (TMA) | campaigns, campaign versions, rules, budget accounts, approvals, over-budget lines | CampaignActivated, CampaignPaused, BudgetThresholdReached, BudgetExhausted | LedgerPosted |
| Rule Engine | none: a pure function, no tables | | |
| Ledger | ledger accounts, ledger transactions, postings, balance projection, holds | LedgerPosted, BalanceNegative, BalanceRecovered | |
| Integration Hub | inbound files, staged lines, processing reports, outbound order deliveries | LinesReady, FileRejected | OrderPlaced, GiftOrderCreated |
| Redemption | reward catalogue, redemptions (state machine), gift orders (state machine), partner adapters | RedemptionIssued, RedemptionFailed, GiftOrderCreated | LedgerPosted |
| Field Sales (SFA) | visits, check-ins, orders (state machine), POSM photos, offline sync log | OrderPlaced | LedgerPosted |
| Notifications | notification log, device tokens | | most events |
| Reporting and Reconciliation | daily reconciliation results, report snapshots (read replica) | ReconciliationMismatch | LedgerPosted |
| Support | cases, manual adjustment requests (maker-checker) | | |
| Migration | migration batches, imported rows, migrated vouchers, side-by-side results | MigrationPosted, CutoverApproved | LedgerPosted |
| Audit | audit records (append-only, archived to write-once storage) | | every admin action |

### 3. Tenancy and shop identity (D1, D2)

*   **Platform tables have no `tenant_id`.**
    *   `shop_identity`: phone, verified name, verification status.
    *   `staff_user`.
    *   `tenant`.
    *   `platform_operator`.

    Only the Identity module and platform operators can read them.
*   **Every other table has `tenant_id` as the first column** of its primary
    key and of every unique key.
*   **The shop link.** `shop_membership (tenant_id, membership_id,
    shop_identity_id, status, tier, ...)` links a platform shop to one brand.
    A brand's users can see the membership rows of their own tenant only.
    They can never list which other brands a shop belongs to.
*   **How row-level security is applied, failing closed.**
    *   Every request and every job opens a transaction and runs
        `SET LOCAL app.tenant_id = <id>` before any query.
    *   Each tenant table has `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL
        SECURITY`.
    *   Tables are owned by a separate `schema_owner` role that the
        application never connects as, so ownership cannot bypass the policy.
    *   Each tenant table has the policy `tenant_id =
        current_setting('app.tenant_id', true)::uuid`. When the setting is
        missing, `current_setting(..., true)` returns NULL. The comparison is
        then never true, so the query returns no rows and every write is
        rejected. A forgotten `SET LOCAL` therefore shows nothing, instead of
        showing everything.
    *   The application connects as a role without `BYPASSRLS`.
    *   Isolation does not stop at the database. Object-storage paths start
        with the tenant (`tenants/{tenant_id}/...`). Export files carry the
        tenant in the path and are signed for that tenant's users only.
        Notification jobs carry `tenant_id` and resolve recipients inside that
        tenant.
    *   A separate `platform_ops` role, used only by named platform jobs
        (multi-brand file split, platform reconciliation), can cross tenants.
        Every use is written to the audit log.
*   **Shop app login.**
    *   A shop owner logs in once with phone and one-time code, or with
        biometrics after the first login.
    *   The app lists the memberships linked to that identity.
    *   Choosing a brand issues a token scoped to `(shop_identity_id,
        tenant_id, membership_id)`.
    *   All further calls use that tenant.
*   **Linking a shop to a brand** happens when one of these finds a match on
    phone number:
    *   the brand imports its shop list;
    *   a rep activates a shop at the counter;
    *   a shop self-registers.

    The match is confirmed with a one-time code sent to the shop owner, and
    the consent is stored. The brand never learns whether the identity
    already existed.
*   **Personal data.**
    *   The platform is the controller of `shop_identity` and of the list of
        links.
    *   Each brand is the controller of its own membership data.
    *   The data processing terms must say so. This is a legal dependency
        (Open Question 9).

### 4. Ledger model (D3)

Double-entry in PostgreSQL. Every business event is one ledger transaction
with two or more postings whose points add up to zero.

| Account type | One per | Normal balance |
|---|---|---|
| `campaign_budget` | campaign | starts at the budget cap (funded by a BUDGET_FUND posting from the tenant's `issuer` account) |
| `shop_points` | shop membership | the shop's spendable points |
| `redeemed` | tenant and reward provider | points spent on rewards |
| `expired` | tenant | points removed by expiry |
| `adjustment` | tenant | manual corrections |
| `issuer` | tenant | the source of all budget |
| `migration` | tenant | the source of opening balances carried over from a brand's previous system |

| Transaction type | Postings | Duplicate key (`UNIQUE (tenant_id, idempotency_key)`) |
|---|---|---|
| EARN | campaign_budget -N, shop_points +N | `earn:{distributor}:{invoice_series}:{invoice_no}:{line}:{campaign_id}` |
| EARN_TOPUP (remainder after a cap is raised) | campaign_budget -N, shop_points +N | `topup:{earn_key}:{budget_version}` |
| RETURN_DEDUCTION | shop_points -N, campaign_budget +N | `return:{distributor}:{return_series}:{return_no}:{line}:{campaign_id}` |
| REDEEM | shop_points -N, redeemed +N | `redeem:{redemption_id}` |
| REFUND | redeemed -N, shop_points +N | `refund:{redemption_id}` |
| EXPIRE | shop_points -N, expired +N | `expire:{membership_id}:{expiry_period}` |
| ADJUSTMENT | shop_points +/-N, adjustment -/+N | `adjust:{adjustment_request_id}` |
| BUDGET_FUND | issuer -N, campaign_budget +N | `fund:{campaign_id}:{budget_version}` |
| OPENING_BALANCE | migration -N, shop_points +N (or the reverse for a negative carried balance) | `opening:{migration_batch_id}:{membership_id}` |

*   **What the key leaves out.** The rule ID and rule version are stored on
    the transaction, not in the key. Editing a rule and re-running a file
    therefore cannot earn the same line twice. Recalculating a campaign after
    a rule fix is an explicit admin action that writes ADJUSTMENT
    transactions through maker-checker.
*   **Balances.** `account_balance (tenant_id, account_id, balance,
    held, version)` is a projection updated in the same transaction as the
    postings. Available points = `balance - held`. It can be rebuilt from the
    postings at any time. The daily reconciliation does exactly that and
    compares the result.
*   **Lock order.** Every transaction that touches balances locks its
    accounts with `SELECT ... FOR UPDATE` in ascending `account_id` order.
    This prevents deadlocks between the batch and live redemptions.
*   **Append-only is enforced by the database.**
    *   The app role has only INSERT and SELECT on `ledger_transaction` and
        `ledger_posting`.
    *   A trigger rejects UPDATE and DELETE even for the owner role.
    *   Corrections are new transactions.
*   **Partitioning.** Postings are partitioned by month, with `tenant_id` as
    the leading index column. Partitions older than 24 months move to cheaper
    storage, but are never deleted within the retention period. Retention is
    a legal question (Open Question 9).
*   **Holds.** `point_hold (tenant_id, hold_id, membership_id,
    redemption_id UNIQUE, points, status ACTIVE|CAPTURED|RELEASED)`. Creating
    a hold increases `account_balance.held` in the same transaction. A hold
    has **no time-based expiry**. It ends only when the redemption reaches a
    final state, so points cannot become spendable while a voucher may still
    be issued.
*   **Negative balance.**
    *   A RETURN_DEDUCTION may take `shop_points` below zero.
    *   While the balance is below zero, the membership's redemption is
        blocked and the app shows the shortfall.
    *   Later EARN postings bring the balance back up. No special offset
        logic is needed.
    *   A balance below zero for more than a tenant-set number of days opens
        a support case.

### 5. Nightly invoice processing

```text
 file arrives (SFTP folder or API batch)
   -> stored as-is in object storage, checksum recorded, inbound_file row (status RECEIVED)
   -> parse job: adapter for the distributor's format -> staged_line rows (canonical fields)
   -> validate: required fields, types, total = qty x price - discount (tolerance per tenant), date not in future
   -> split by SKU ownership: each line gets a tenant_id; lines for SKUs no tenant owns are counted and dropped
   -> map customer code -> shop membership (per tenant); unmapped lines wait in an UNMAPPED queue
   -> one earn job per (tenant, campaign) per nightly run, processing that campaign's lines in one fixed order
   -> rule engine (pure function) -> ledger transactions -> notification jobs (same transaction)
   -> per-distributor processing report
```

*   **Canonical line fields.**
    *   Distributor code, customer code, invoice series, invoice number,
        invoice type (SALE, RETURN, ADJUSTMENT), original invoice reference
        (for returns and adjustments).
    *   Invoice date with time zone (+07:00 assumed if absent), line ID
        (string), SKU code, quantity (positive; the sign comes from the
        invoice type).
    *   Unit price, whether the price includes VAT, discount, VAT rate, line
        total.
    *   Money is stored as `NUMERIC(18,2)` VND. Points are `BIGINT`.
*   **Corrected invoices.** The same invoice series and number arriving with
    different content is not ignored and not overwritten. It is marked
    CONFLICT, and the distributor is asked for an ADJUSTMENT invoice.
*   **Late files.** A file that arrives after 02:00 is processed in the next
    run, or on demand by the distributor's admin. It does not count against
    the 06:00 target.
*   **Unmapped lines.** These are kept for a number of days set by the tenant
    (default 30). They earn automatically once the mapping is added, then
    expire with a report.
*   **Isolation in the split step.** The split runs as `platform_ops`. Once a
    line carries its `tenant_id`, every following job runs scoped to that
    tenant.

### 6. Rule engine

A pure TypeScript function with no database access. It takes:

*   the invoice's eligible lines;
*   the campaign version;
*   the shop's tier on the invoice date;
*   the shop's earned-so-far totals for the cap windows.

It returns proposed EARN amounts per line with an explanation. The same
function serves the live batch, campaign simulation and return recalculation.
Evaluation order:

1.  **Eligibility.**
    *   The invoice date is inside the campaign dates or the grace period.
    *   Channel, outlet type, region and distributor match.
    *   The campaign is ACTIVE or BUDGET_EXHAUSTED. A campaign that a user
        PAUSED by hand earns nothing for the lines dated while it was paused.
    *   An exhausted campaign still runs the rules, so the points a line would
        have earned can be recorded (section 7).
2.  **Exclusions.** Drop lines on the exclusion lists (SKU or shop), and
    always drop the tenant's legal exclusion list (for example infant
    formula SKUs). Campaign makers cannot override the legal list.
3.  **Base points.** Spend tiers or fixed rate on the remaining invoice value
    (pre-tax or post-tax per campaign setting). Add SKU bonuses and combo
    bonuses.
4.  **Tier multiplier.** Apply the shop's tier multiplier.
5.  **Earning caps.** Apply the shop's daily, weekly and monthly caps set on
    the campaign, cutting the excess.
6.  **Round.** Round each amount down to whole points.
7.  **Allocate to lines.** Invoice-level points (tiers, combos) are spread
    over eligible lines by value, so returns can be matched line by line.

The budget check is not part of the function. The Ledger enforces it when it
posts (section 7).

**Default product rules.** Each tenant can change these in its settings.
Settings changes go through maker-checker. These defaults apply until a
design partner confirms or replaces them. Any default the owner rejects
becomes an open question that blocks build step 3.

| Rule | Default | Worked example |
|---|---|---|
| Expiry order | Points expire oldest first. Each EARN or EARN_TOPUP opens a lot that expires 12 months after the month it was posted, at the end of that month. | 500 points earned on 10/01/2026 and 300 earned on 05/03/2026. A redemption of 600 uses the January lot first (500), then 100 from March. The remaining 200 March points expire on 31/03/2027. |
| Expiry and held points | Held points do not expire while held. If a hold is released after its lot's expiry date, those points expire in the next monthly run. | 2,000 points held on 30/03 from a lot expiring 31/03. The partner fails on 02/04 and the hold is released. The 2,000 points expire in the April run. |
| Expiry and negative balance | A negative balance never expires and never grows by expiry. Expiry runs only on positive lots. | A shop at -120 points with no positive lots: the expiry run writes nothing. |
| Returns against lots | A RETURN_DEDUCTION consumes the lots of the invoice it reverses first, then the oldest remaining lots. | A return of 120 points on invoice 0004380 removes the 120-point lot that invoice created. |
| Tier gain and loss | A tier is set from the shop's posted EARN points in the previous calendar quarter: Thành viên below 5,000, Bạc from 5,000, Vàng from 20,000, Kim cương from 60,000. It is recalculated on the first day of each quarter. It moves up at most one level and down at most one level per quarter. | A shop with 23,400 points in Q3 is Vàng from 01/10. It earns 3,100 in Q4, so it drops to Bạc on 01/01, not to Thành viên. |
| Tier multiplier | Thành viên ×1.0, Bạc ×1.1, Vàng ×1.2, Kim cương ×1.5. Applied at rule engine step 4. The rule engine uses the tier on the invoice date. | A Vàng shop's 200 base points become 240. |
| Two campaigns on one line | Allowed only when both campaigns are marked "can stack". Otherwise the campaign that started earliest wins, and the other records the line as "not eligible: overlapping campaign". The overlap warning at campaign approval names the losing campaign. | Campaign X (stacking) and Y (stacking) both reward line 3: both pay. Campaign Z (not stacking) started after X: line 3 pays X only. |
| Price basis | Pre-tax line total after discount, unless the campaign says post-tax. | A 1,100,000 VND line with 100,000 VND VAT counts as 1,000,000 VND. |
| Grace period | Invoices dated inside the campaign are accepted for 7 days after it ends. The campaign maker sets this, from 0 to 30 days. | A campaign ends 30/11. An invoice dated 29/11 that arrives on 05/12 still earns. One that arrives on 08/12 does not. |

**Target.**

*   **What it is.** A target is not stored. It is derived from the next
    spend tier of an ACTIVE campaign that the shop is eligible for, set
    against the shop's posted eligible spend in that campaign so far.
*   **How the gap is computed.** The gap is that tier's threshold minus the
    spend so far. The reward is that tier's points.
*   **When there is more than one.** When several campaigns have a next tier,
    the shop app and the rep app show the one with the smallest gap.
*   **Suggested products.** These are the campaign's bonus SKUs and combo SKUs
    that the shop has not bought in the current campaign period.
*   **Wording.** One wording is used everywhere: "Còn 250.000 ₫ doanh số để
    nhận thêm 1.000 điểm" (in English: "250,000 VND more to earn 1,000
    points").

### 7. Budget enforcement

*   **One ordered pass per campaign.**
    *   Each nightly run creates one earn job per campaign. The job processes
        that campaign's eligible lines in one fixed order: invoice date, then
        distributor, invoice series and number, then line.
    *   Different campaigns run in parallel. Lines within one campaign never
        do.
    *   An invoice that two campaigns both reward is posted once by each
        campaign's job, under different idempotency keys. The key already
        includes `campaign_id`.
    *   Every EARN debits the campaign budget account under its row lock.
        Since one job owns that row for the whole pass, there is no contention
        and no race.
    *   Who receives the last points before the cap is reproducible on every
        re-run.
    *   At about 100,000 lines a night per large tenant, one ordered pass per
        campaign fits the 02:00 to 06:00 window. The month-end load test with
        several tenants at once (Verification Plan) confirms this.
*   **Budget exhausted is a state, not a pause.**
    *   When a posting would take the budget below zero, the posting is cut
        to the remaining amount, and the campaign moves to BUDGET_EXHAUSTED.
    *   The rest of that line, and every later eligible line, is recorded in
        `over_budget_line` with the points it would have earned and its place
        in the order.
    *   The campaign's Trade Marketing Checker then decides.
        *   **Raising the cap** (through maker-checker) writes a BUDGET_FUND
            and pays the recorded lines as EARN_TOPUP, in the recorded order,
            until the new budget is used.
        *   **Declining** marks them declined with a reason that shops can
            see in their history.
    *   PAUSED means only a manual pause by a user.
*   **Alerts.** The 80% and 100% alerts come from the `BudgetThresholdReached`
    and `BudgetExhausted` events. They go to the campaign's Trade Marketing
    Checker, with a copy to Finance at 100%.

### 8. Returns

When a RETURN line arrives with a reference to the original invoice:

1.  **Find the original.** Look up the original invoice's EARN transactions.
    If there are none, the line waits in a queue and nothing is deducted.
2.  **Rebuild the remaining invoice.** Apply all returns received so far to
    the original lines.
3.  **Recalculate.** Run the rule engine on what remains, using the same
    campaign version as the original.
4.  **Deduct the difference.**
    *   For each line and campaign, the deduction is posted points minus
        recalculated points minus deductions already made.
    *   "Posted points" means the EARN and EARN_TOPUP actually posted for that
        line, not the rule output. A line that was cut at the budget cap is
        never charged back for points it did not receive.
    *   The deduction is never negative, and is never more than the posted
        points.
    *   Write it as RETURN_DEDUCTION.
5.  **Where returned points go.**
    *   If the campaign is ACTIVE, PAUSED or BUDGET_EXHAUSTED, the
        RETURN_DEDUCTION credits that campaign's budget account. The budget
        can be spent again, and an exhausted campaign with budget back returns
        to ACTIVE.
    *   If the campaign is ENDED or CLOSED, the RETURN_DEDUCTION credits the
        tenant's `issuer` account, so the points go back to the brand's
        unallocated budget.

This removes a tier or combo bonus when a return breaks it (CUJ 3). Returns
for invoices older than a tenant-set limit go to Support instead of being
processed automatically.

### 9. Redemption

State machine for e-vouchers:

```text
INITIATED -> HELD -> ISSUING -> ISSUED
                        |-----> FAILED      (partner confirms failure)
                        '-----> PENDING -> ISSUED | FAILED   (status lookup by our request ID)
```

*   **HELD.**
    *   The app sends the reward and a PIN.
    *   The platform checks: available points ≥ cost, membership not blocked,
        daily redemption limit not reached, reward in stock.
    *   It writes a `point_hold` and the redemption row in one transaction.
*   **ISSUING.** The platform calls the partner adapter with `redemption_id`
    as our request reference, using a 2.5-second timeout.
*   **ISSUED.** In one transaction: write the REDEEM transaction, mark the
    hold CAPTURED, and store the voucher code encrypted.
*   **FAILED.** Mark the hold RELEASED. No ledger entry is written.
*   **PENDING.**
    *   Covers timeouts and network errors. The app says "processing".
    *   A job asks the partner for the status by our reference, with backoff,
        for up to 24 hours. After that a support case is opened.
    *   The hold stays ACTIVE the whole time.
*   **Daily reconciliation.** Each tenant's ISSUED redemptions are matched
    against each partner's statement.
*   **Dependency.** UrBox and Got It must accept a client reference and offer
    a status lookup (Open Question 10). If either does not, that partner
    cannot be used for real-time redemption.

**Physical gifts.**

*   **Flow.**
    1.  Confirming a gift writes REDEEM and creates a gift order: CREATED,
        then SENT_TO_DISTRIBUTOR, ACCEPTED, PACKED, OUT_FOR_DELIVERY.
    2.  The order then ends as DELIVERED, or as REJECTED or FAILED.
    3.  The shop may cancel while the order is CREATED or ACCEPTED, which
        writes a REFUND.
    4.  REJECTED, or FAILED twice, also writes a REFUND.
*   **Delivery confirmation.** Delivery is confirmed in the rep app: the shop
    owner enters a one-time code, and the rep takes a photo.
*   **Who owns it.** Redemption owns the state. The Integration Hub only
    delivers the order to the distributor (API, or the distributor portal for
    distributors with no API).

**Other benefits** (training seats, tier upgrades, insurance and software
codes) use the same REDEEM flow. Each has its own fulfilment adapter. A brand
switches each benefit type on or off in tenant settings.

### 10. Field sales (SFA)

*   **Works offline.** The rep app stores today's route, shop details,
    balances and the product list in a local SQLite database (Drift). It
    works with no signal.
*   **Check-in.** A check-in records GPS, accuracy, time and a mock-location
    flag on Android. It is accepted within 50 metres. Outside that, the rep
    gives a reason and a photo, and the check-in is flagged for the manager.
*   **Orders.**
    *   Each order gets a `client_order_id` on the phone. On sync, the server
        accepts each `client_order_id` once.
    *   States: DRAFT, SUBMITTED, then ACCEPTED or REJECTED (with a reason),
        then INVOICED.
    *   Orders go to the distributor through the outbound adapter. For a
        distributor with no API, they go to the distributor portal queue.
*   **Points shown offline.** Balances and targets carry an "as of" time.
    The phone never calculates points.
*   **Sync conflicts.** The server wins for shop data and balances. The phone
    wins for visit records and orders, which are append-only, so nothing
    conflicts.
*   **Reps who serve more than one brand.** The token is scoped to one tenant
    at a time, as in the shop app.

### 11. Adapters

| Interface | Implementations at launch | Contract |
|---|---|---|
| `InboundInvoiceAdapter` | Canonical CSV (published spec), SAP export, Lac Viet export, Fast export | file in -> canonical lines out, with line-level errors |
| `OutboundOrderAdapter` | REST (per ERP), distributor portal queue | order out -> accepted / rejected with reason |
| `RewardProviderAdapter` | UrBox, Got It | issue(reference), status(reference), statement(date) |
| `MessageAdapter` | SMS brandname, Zalo ZNS, FCM push | send(template, params) -> delivery id |

One adapter is written per accounting system, not per distributor. A
distributor whose export does not match any adapter must use the canonical
CSV.

### 12. Security and audit

*   **Staff logins.** Email and password with a second factor for every
    staff role. OpenID Connect sign-in per tenant can come later.
*   **Shop and rep logins.** One-time code by SMS or Zalo ZNS, rate-limited
    per phone number and per device.
*   **Roles.**
    *   Roles are per tenant: Super Admin, Trade Marketing Maker, Trade
        Marketing Checker, Finance, Support, Sales Rep, Distributor Admin,
        Auditor (read only).
    *   Platform roles are separate: Platform Operator and Platform Auditor.
    *   Maker-checker is enforced in code: the approver must be a different
        user holding a checker role, for campaigns, budget raises, manual
        adjustments and reward catalogue changes.
*   **System-to-system calls.** OAuth 2.0 client credentials per distributor
    and per partner, plus an IP allow-list, plus an HMAC-SHA256 signature over
    the body, timestamp and nonce. Replays are rejected for 5 minutes.
*   **Encryption.**
    *   TLS 1.3 everywhere.
    *   Storage encrypted at rest.
    *   Phone numbers and voucher codes are additionally encrypted in their
        columns.
*   **Audit.**
    *   Every admin action writes an append-only audit row. This covers
        create, edit, approve, export, login, role change and cross-tenant
        operations.
    *   Rows are archived daily to a write-once storage bucket.

### 13. Observability

*   **One trace from file to notification.**
    *   Every inbound file gets a correlation ID. It is carried on staged
        lines, jobs, ledger transactions and notifications.
    *   Every log line and metric carries `tenant_id`.
    *   OpenTelemetry tracing runs across api, worker and scheduler.
*   **Alerts per tenant:**
    *   batch not finished by 05:00;
    *   queue depth or failed jobs above threshold;
    *   partner error rate above 5% over 5 minutes;
    *   any reconciliation mismatch;
    *   low prepaid balance at a voucher partner.
*   **Shared-database protection** (because of D2 and D4):
    *   per-tenant job concurrency limits;
    *   per-tenant API rate limits;
    *   a statement timeout on report queries;
    *   reports run on the read replica.

### 14. Visual direction (rendered surfaces)

The direction comes from the reference board (Direction A, "Quiet ledger") and
the Linear taste file. The structure, density and restraint come from Linear,
not its palette or type. The app style sheets were dealt with the
design-taste-frontend draw tool:

| Surface | Chosen sheet | Command to reprint |
|---|---|---|
| Web admin, distributor portal | Achromatic ledger (`--app --kind analytics`, seed 550737063) | `draw.mjs --app --kind analytics --seed 550737063` |
| Shop app, rep app | Accent ladder (`--app --kind smb-admin`, seed 1912441224) | `draw.mjs --app --kind smb-admin --seed 1912441224` |

*   **Why these two.**
    *   The admin chrome holds no colour. Money and counts are set in ink.
        The tenant's hue goes only on the main data element and on status
        signals.
    *   In the apps, the tenant's hue is used at full strength only on small
        marks (the primary button, the active tab, the balance progress
        track). Its pale tints fill areas.
    *   Both work with any tenant colour, so re-branding is one token change.
*   **The dealt accent colours are placeholders.** The raspberry `#b8336a`
    and the blue `#1d5fbf` are replaced at runtime by each tenant's colour,
    which is checked at onboarding for 3:1 contrast on white.
*   **Rejected sheets.** Each rejection is recorded:

    | Sheet | How it was dealt | Why it was rejected |
    |---|---|---|
    | Pastel consumer | `--app --kind wallet`, seed 1601845473 | Several category hues compete with the single tenant accent, and it is pitched at consumers |
    | Quiet instrument | page direction, seed 1561736710 | Marketing-page composition (one narrow column, serif display) with no rules for dense app screens. Kept as a candidate for a future Loyalty System marketing site |
    | Product performs, Printed annual | page directions | Marketing-page directions |
    | Colour chapters, One motif, Dark room | page directions | Marketing-page directions. Dark room also conflicts with brightly lit shop counters |

*   **Retailer app earning moment.** When new points arrive after the
    nightly batch, the coin mark is shown with a count-up of at most 400ms.
    It is disabled under reduced motion. This is the one motion element
    beyond state transitions.
*   **Typeface.** It must render Vietnamese stacked diacritics (ệ, ữ, ở)
    cleanly at 13 to 36px. The face itself is chosen during the build and
    checked against that test.
*   **Token source.** `<project>/design-tokens.json`, with one tenant
    override layer for accent, logo and app name.

#### 14a. Rendered screens and states (OpenDesign export, 2026-11-14)

There are 31 screens, generated in OpenDesign and exported to
`.paul/design/opendesign/`. Each has a full-page screenshot in
`<surface>/screens/`.

All of them were checked at 1440px wide with these results:

*   no horizontal overflow;
*   no console errors;
*   no reviewer findings left open.

The batch plan and the fixes applied are in
[`opendesign/00-plan.md`](../opendesign/00-plan.md).

| Surface | Folder | Screens |
|---|---|---|
| Shop app (Flutter) | `opendesign/shop-app/` | `01-dang-nhap` to `13-don-qua` (13) |
| Rep app (Flutter) | `opendesign/rep-app/` | `01-tuyen-hom-nay` to `06-kich-hoat` (6) |
| Web admin and distributor portal (Next.js) | `opendesign/admin/` | `01-tong-quan` to `12-di-dong` (12) |

**Data states the API must expose, and where each one is drawn:**

| State | Screen |
|---|---|
| First morning, before any batch | shop `03-trang-chu` (variant), admin `01-tong-quan` (variant) |
| Data age ("Cập nhật lúc", "Dữ liệu lúc") | every balance on shop `03`, `04` and `05`, rep `03` |
| Negative balance, redemption locked | shop `03-trang-chu` (variant) |
| PENDING redemption, points held | shop `06-doi-qua-dang-xu-ly`, admin `08-doi-qua` (24-hour queue, then Support) |
| Partner confirmed failure, points released | shop `11-doi-qua-that-bai` |
| Offline / stale | shop `12-loi-ket-noi`; rep `01`, `04` and `05` |
| Empty | shop `04` and `09`, admin `02` |
| Loading | shop `05-doi-qua` (skeleton variant) |
| Budget exhausted | admin `02-chien-dich` ("Hết ngân sách") |
| Late file, unmapped lines, conflicting lines | admin `05-hoa-don-npp`, portal `11-cong-npp` |
| Reconciliation mismatch | admin `07-doi-soat` |
| Check-in outside radius, fake location | rep `02-check-in` (variants) |
| Admin at 390px | admin `12-di-dong` |

**Token files.** Each surface has three files: `DESIGN.md`,
`tokens.json` (W3C DTCG format) and `tailwind.config.js`. All three are
generated with `@google/design.md` 0.4.0. Lint reports 0 errors; the only
warnings are unused hover and pressed tokens.

The three projects name their tokens differently:

| Project | Token prefix |
|---|---|
| Shop app | `--color-*` |
| Rep app | `--color-*` |
| Admin | `--c-*` |

Before build, merge them into the single `loyalty-admin/design-tokens.json`
from D6. The merge has two parts:

*   one base set, shared;
*   two surface layers:
    *   Accent ladder for the apps;
    *   Achromatic ledger for the admin.

**Measured contrast (WCAG ratio, from the token values):**

| Pair | Ratio |
|---|---|
| White on the accent `#b8336a` | 5.65:1 |
| Accent on white | 5.65:1 |
| Muted text (shop) | 5.54:1 |
| Muted text (admin) | 5.33:1 |
| Positive | 5.22:1 |
| Negative | 5.78:1 |
| Warning | 7.09:1 |
| Control border | 4.83:1 |
| Sample brand B (white on `#0f6b6b`) | 6.30:1 |
| Sample brand C (white on `#2a4fc7`) | 6.90:1 |
| Rejected example accent `#F2A7C3` | 1.89:1 (correctly shown as failing on admin `10-cai-dat`) |

**Still open from the Stage 7 visual blockers:**

*   **B1.** One-sentence idea per surface and the competitor test. These are
    not written yet.
*   **B3.** Runnable UI gates.
    *   The admin's web render checks still need wiring into CI.
    *   For the Flutter apps, golden tests on these screens plus a token
        contrast check are the stated substitute.

### 15. Tenant migration and side-by-side run

For a brand that moves from another loyalty system. A brand with no previous
programme skips steps 1 to 3.

1.  **Import.**
    *   The brand (or the platform operator) uploads an export from the old
        system. Each row gives:
        *   shop identifier and phone;
        *   balance;
        *   tier;
        *   points expiring, by period;
        *   unused vouchers (partner, code, expiry).
    *   Rows are matched to shop memberships with the same rules as linking
        (section 3). Unmatched rows wait in a queue.
2.  **Dry run.**
    *   The import is validated and totalled without posting anything.
    *   The brand's Finance user sees the shop count, the point total and the
        rows that failed.
    *   The import cannot proceed until those totals match the brand's own
        figures.
3.  **Post with maker-checker.**
    *   An approved migration batch writes one OPENING_BALANCE transaction per
        membership. The postings run from the tenant's `migration` account to
        `shop_points`.
    *   Expiring points keep their original expiry periods, so the expiry run
        treats them like any other points.
    *   Unused vouchers are copied into wallets as already-issued records,
        with no ledger effect.
    *   The duplicate key is `opening:{migration_batch_id}:{membership_id}`.
        A second batch for the same shop is refused unless the first batch is
        reversed with ADJUSTMENT transactions.
4.  **Side-by-side run.**
    *   For a period the brand sets (default 4 weeks), the old system stays
        the record of truth and Loyalty System runs in parallel.
    *   Every day the brand uploads the old system's closing balances. A
        reconciliation job compares them with Loyalty System balances, per
        shop.
    *   Differences are listed with the ledger entries that explain them.
    *   Redemption in Loyalty System stays switched off for the tenant (a
        feature switch) until cut-over, so the two systems cannot both pay
        out.
5.  **Cut-over.**
    *   Cut-over happens when the daily comparison has shown 0 unexplained
        differences for the period. Finance approves it through
        maker-checker.
    *   Redemption is then switched on and the brand retires the old system.
6.  **Rollback.**
    *   Before cut-over, rollback means switching the tenant off. The old
        system was never stopped.
    *   After cut-over, a bad opening balance is corrected with ADJUSTMENT
        transactions. Ledger rows are never deleted.

## Alternatives Considered

Sources:

*   the brief's "Alternatives Weighed" table;
*   the options presented for decisions D1 to D5 while drafting the
    Technical Plan;
*   the visual directions dealt for section 14 (recorded there).

### Product and scope

#### Alternative A: Buy an existing loyalty or field sales product

*   **Pros**:
    *   Fastest route to a working system.
    *   The distributor integrations and field habits already exist.
    *   Lower build risk.
*   **Cons**:
    *   Nothing to own or resell.
    *   Margin and roadmap belong to the vendor.
*   **Reason for Rejection**: The owner's goal is a business that owns its
    product.

#### Alternative B: Build for one named customer and hand over the code

*   **Pros**:
    *   One customer's real requirements and data from day one.
    *   Paid development.
*   **Cons**:
    *   The customer owns the code, so there is nothing to sell to a second
        brand.
    *   The design bends to one customer's rules.
*   **Reason for Rejection**: The owner chose to build its own product with no
    named customer. The cost of that choice is recorded as Goal 1: there is no
    demand evidence until a design partner signs.

#### Alternative C: A smaller first release

Scope of this option: ledger, invoice intake, campaigns, one voucher partner,
shop app and admin. SFA, physical gifts and other benefits would be deferred.

*   **Pros**:
    *   Roughly half the effort.
    *   It proves the core loop that every brand needs.
    *   It avoids building the parts that vary most by brand before any brand
        has signed.
*   **Cons**:
    *   No field sales app, which some brands may treat as the main purchase.
    *   A narrower first offer.
*   **Reason for Rejection**: The owner chose the full six-part platform. The
    reviewers' reason for proposing it still stands:
    *   effort is 2 to 3 times the original budget;
    *   SFA and rewards vary most between brands.

    It is tracked as Open Question 7.

#### Alternative D: Integrate an existing field sales tool instead of building SFA

*   **Pros**:
    *   Removes the largest hidden piece of work: offline ordering and
        write-back to each distributor's accounting system.
    *   Reps keep a tool they already know.
*   **Cons**:
    *   Depends on a third party's API.
    *   Loyalty data appears inside someone else's app.
    *   Brands without that tool get nothing.
*   **Reason for Rejection**: Covered by the full-platform decision. Whether
    "Newspage" in the original plan names an existing product is still
    unknown (Open Question 4).

### Architecture

#### Alternative E: A separate shop account per brand (D1, option B)

*   **Pros**:
    *   The strongest and simplest separation: no cross-brand data at all.
    *   Each brand is clearly the only controller of its shop data.
*   **Cons**:
    *   A shop that sells three brands signs up and is verified three times.
    *   Every new brand's sign-up starts from zero.
    *   It rules out a single shared app.
*   **Reason for Rejection**: The owner chose one platform account (D1). The
    platform therefore holds the cross-brand links and is responsible for
    protecting them.

#### Alternative F: Separate brand accounts with an optional link (D1, option C)

*   **Pros**: Separation by default, with one app for shops that opt in.
*   **Cons**:
    *   Two identity levels.
    *   Consent and link flows to build.
    *   The most identity work, on a schedule already over budget.
*   **Reason for Rejection**: The owner chose D1 option A.

#### Alternative G: A database per brand (D2, option B)

*   **Pros**:
    *   Physical separation and an encryption key per brand.
    *   Per-brand backup and restore.
    *   One brand's load stays in its own database.
*   **Cons**:
    *   Schema changes run once per brand and can fail partway.
    *   Splitting a multi-brand distributor file writes to several databases
        with no shared transaction.
    *   Higher running cost per brand.
*   **Reason for Rejection**: The owner chose a shared database with
    row-level security (D2).
*   **Revisit if**: a brand's procurement requires physical separation. The
    shared design keeps `tenant_id` first in every key, so moving one brand to
    its own database later is a data export, not a redesign.

#### Alternative H: Shared by default with paid dedicated stacks (D2, option C)

*   **Pros**: Cheap for most brands, and it wins deals that require physical
    separation.
*   **Cons**:
    *   Two operating modes.
    *   Shop identity becomes a cross-network dependency.
    *   A distributor shared across stacks needs routing between them.
*   **Reason for Rejection**: The owner chose D2 option A.

#### Alternative I: A dedicated ledger engine (TigerBeetle) (D3, option B)

*   **Pros**:
    *   Double-entry and duplicate rejection are enforced by the engine.
    *   Holds with timeouts are built in.
    *   Very high write capacity.
*   **Cons**:
    *   A second data store with its own 10-year retention.
    *   An outbox is needed between PostgreSQL and the ledger.
    *   No row-level security.
    *   Little local operating experience in Vietnam.
*   **Reason for Rejection**: The owner chose PostgreSQL only (D3). The
    double-entry rules become our code and are covered by the reconciliation
    tests in the Verification Plan.

#### Alternative J: An open-source ledger service (Formance Ledger) (D3, option C)

*   **Pros**: Double-entry built in, running on PostgreSQL.
*   **Cons**:
    *   A separate service.
    *   The same commit-across-two-systems problem as TigerBeetle.
    *   Lock-in to its API and roadmap.
*   **Reason for Rejection**: The owner chose D3 option A.

#### Alternative K: BullMQ on Redis for all jobs (D4, option A, the original plan)

*   **Pros**:
    *   Mature, fast and well-supported with NestJS.
    *   Good dashboards.
*   **Cons**:
    *   Queuing a job and committing the ledger cannot happen in one
        transaction.
    *   Processing one shop's jobs in order is a paid feature.
    *   Losing Redis loses jobs silently.
*   **Reason for Rejection**: The owner chose a PostgreSQL-backed queue (D4).
    Redis keeps only cache, rate limits and sessions.

#### Alternative L: Split queues by risk (D4, option C)

*   **Pros**: Transactional safety for money jobs, and Redis throughput for
    notifications.
*   **Cons**:
    *   Two queue systems to run.
    *   A job put on the wrong one breaks the safety guarantee.
*   **Reason for Rejection**: The owner chose D4 option B.

#### Alternative M: A branded app per brand (D5, option B), or shared plus paid branded (D5, option C)

*   **Pros**:
    *   Brands get their own store presence and notifications.
    *   A stronger selling point to large brands.
*   **Cons**:
    *   A shop with three brands installs three apps, which undoes most of
        D1.
    *   Store review work grows with each brand.
    *   Apple may reject near-identical template apps.
*   **Reason for Rejection**: The owner chose one shared app per audience
    (D5).

#### Alternative N: Point holds in Redis (the original plan)

*   **Pros**: Fast, and simple to code.
*   **Cons**: A Redis restart or failover loses holds, so the same points can
    be spent twice.
*   **Reason for Rejection**: Holds must be in the same transaction as the
    balance (section 4).

#### Alternative O: Redis Redlock for ledger correctness (the original plan)

*   **Pros**: Prevents two workers from processing the same file at once.
*   **Cons**: Not safe for correctness. A lock can expire while its holder is
    still working.
*   **Reason for Rejection**: Per-account row locks inside the posting
    transaction, plus unique duplicate keys, give the guarantee. A queue
    singleton key covers the "one file at a time" need.

#### Alternative P: A duplicate key that includes the rule ID (the original plan)

*   **Pros**: Lets one line earn under several rules independently.
*   **Cons**: Editing a rule and re-running the file produces new keys, and
    the line pays again. It also has no answer for transactions with no
    invoice.
*   **Reason for Rejection**: Keys are defined per transaction type, and the
    rule is stored as data (section 4).

#### Alternative Q: Pro-rata deduction for every partial return (the original plan)

*   **Pros**: Simple, and easy to explain.
*   **Cons**: A shop can buy past a bonus tier, return part of the order, and
    keep most of the bonus.
*   **Reason for Rejection**: Returns recalculate the remaining invoice
    (section 8).

#### Alternative R: Refund points on partner timeout (the original plan)

*   **Pros**: The shop gets its points back quickly.
*   **Cons**: The partner may have issued the voucher after the timeout, and
    the shop then has both.
*   **Reason for Rejection**: A timeout leads to PENDING and a status lookup
    (section 9).

#### Alternative S: A fixed 5,000 requests-per-second target on Kubernetes and a Redis cluster (the original plan)

*   **Pros**: Headroom for spikes.
*   **Cons**:
    *   Not based on any measured or modelled load: points arrive in a
        nightly batch.
    *   It costs DevOps time that monitoring needs more.
*   **Reason for Rejection**: Capacity is sized per tenant from modelled
    invoice lines and from a modelled push-notification spike. The hosting
    platform is Open Question 8.

#### Alternative T: Nationwide go-live in week 14 (the original plan)

*   **Pros**: One launch date.
*   **Cons**:
    *   No pilot.
    *   No side-by-side run with any system a brand moves from.
    *   No rollback.
*   **Reason for Rejection**: Every brand starts with a pilot of one channel,
    one region and 2 to 4 distributors (Goal 1). It goes wider only after two
    clean weeks of reconciliation.

#### Alternative U: One monorepo, or two repositories (TypeScript and mobile)

*   **Pros**:
    *   A change that cuts across API and clients ships in one commit.
    *   The admin could import the rule engine directly.
*   **Cons**:
    *   Two toolchains in one repository.
    *   CI must work out which apps a change affects.
    *   Everyone has access to everything.
*   **Reason for Rejection**: The owner chose one repository per deployable
    (decision D6). Version drift is contained in two ways:
    *   the rule engine lives only in `loyalty-api`;
    *   only the API contract is shared, as generated clients.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**:
    *   Brand isolation through row-level security, tested on every release
        (Verification Plan).
    *   Shop identity and its brand links are personal data controlled by the
        platform. Phone numbers and voucher codes are encrypted in their
        columns.
    *   Maker-checker applies to campaigns, budget raises, manual adjustments
        and reward catalogue changes.
    *   Audit records are append-only and archived to write-once storage.
    *   An external penetration test is required before the first pilot.
*   **Performance & Latency**:
    *   Ordinary API reads and writes: under 200ms at the 95th percentile.
    *   E-voucher redemption: final result or PENDING in under 3 seconds at
        the 95th percentile.
    *   Every file received by 02:00 is processed by 06:00.
    *   Load is sized per tenant from modelled invoice lines (about 100,000 a
        day for a 30,000-shop brand, 5 times that at month end) and from a
        modelled push spike (every shop of the largest tenant opening the app
        within 10 minutes).
*   **Availability & Recovery**:
    *   Availability target: 99.9% a month for the API.
    *   PostgreSQL high availability with point-in-time recovery. Target
        recovery point: 5 minutes or less. Target recovery time: 1 hour or
        less.
    *   A restore drill is run before the first pilot.
*   **Rollout & Rollback**:
    *   Every brand goes live as a pilot (Goal 1). Feature switches per tenant
        cover each reward type, SFA ordering and each distributor adapter.
    *   Database migrations only add things. Columns are removed in a later
        release.
    *   App releases keep the previous API version working for 60 days.
    *   **Ledger correction.** A bad batch is never rolled back by deleting
        ledger rows. It is reversed with ADJUSTMENT transactions through
        maker-checker.

--------------------------------------------------------------------------------

### Additional Resources

*   [concepts brief, revision 2](../concepts_brief.md) and the six
    brainstorm reviewer findings it summarises
*   [reference board](../reference-board-loyalty-system.md) and
    [Linear taste file](../taste/linear.app.md)
*   [.paul/PLANNING.md](../../PLANNING.md) (original plan, PRD V3)

### Future Improvements

*   **Dedicated database for a brand that requires it**: possible because
    every key leads with `tenant_id` (Alternative G).
*   **Real-time invoice feed**: for distributors whose systems can push
    invoices as they are issued.
*   **A branded app as a paid option**: Alternative M, if large brands make it
    a condition of signing.
*   **A Loyalty System marketing site**: using the "quiet instrument"
    direction (seed 1561736710).

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Repository layout (decision D6)

| Repository | Contents | Publishes |
|---|---|---|
| `loyalty-api` | NestJS backend (api, worker, scheduler), rule engine, database migrations, infrastructure code, integration specs | OpenAPI contract (`openapi.json`); `@loyalty/api-client` (private npm, TypeScript) |
| `loyalty-admin` | Next.js web admin, platform console, distributor portal; owns `design-tokens.json` | `@loyalty/design-tokens` (private npm: CSS variables and TypeScript); `packages/loyalty_tokens/` (Dart package, consumed by git tag) |

**Companion files.** Three files beside this spec hold the detail the plan
below refers to. Each is part of the spec and changes only through review:

| File | Holds |
|---|---|
| [loyalty-system/api.md](loyalty-system/api.md) | Every endpoint: method, `/v1` path, caller, request, response, errors, the screen it serves; the error envelope and pagination rule |
| [loyalty-system/schema.md](loyalty-system/schema.md) | Column-level DDL for every table, roles, the RLS recipe, the platform tables exempt from it |
| [loyalty-system/tokens-map.md](loyalty-system/tokens-map.md) | The merged token names for all three surfaces, the tenant colour ladder derivation, and how tokens reach Flutter |
| `loyalty-shop-app` | Flutter shop app | store builds |
| `loyalty-rep-app` | Flutter rep app | store builds |

**Dependency rules.**

*   Only `loyalty-api` defines data and behaviour.
*   The admin and both apps depend on the published contract and tokens, at
    pinned versions.
*   The admin never imports the rule engine. Campaign simulation calls
    `POST /campaigns/{id}/simulate`.
*   Each Flutter app generates its own Dart client from the pinned
    `openapi.json`, with openapi-generator (`dart-dio`).
*   The endpoint contract is `api.md`. The generated OpenAPI document must
    match it; the `contract:check` job compares them.
*   The two Flutter apps share no code package other than
    `loyalty_tokens`. Login, brand switcher and theme glue are duplicated in
    each app. This is the accepted cost of D6.

**Pinned dependencies** (name and major version; a minor upgrade needs no
review, a major one does). The majors below are the choice at the time of
writing. Step 1 confirms each against the current release and records it in
the lockfile (`pnpm-lock.yaml`, `pubspec.lock`) and, for Flutter, in
`.fvmrc`; a newer major is taken only by review.

| Repository | Dependencies |
|---|---|
| `loyalty-api` | Node 22, NestJS 11, TypeScript 5, `pg` 8, Kysely 0.27 with `kysely-codegen`, pg-boss 10, node-pg-migrate 7 (runs the raw `.sql` files), Vitest 2 with `@vitest/coverage-v8`, ioredis 5, `@aws-sdk/client-s3` 3, ssh2-sftp-client 11, argon2, otplib 12, jose 5, firebase-admin 12, `@nestjs/swagger` 8, csv-parse 5, fast-xml-parser 4, exceljs 4, OpenTelemetry SDK 1, fast-check 3, squawk (migration lint), oasdiff (contract check). SMS and Zalo ZNS use a thin HTTP adapter, no SDK. |
| `loyalty-admin` | Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS 4 (input: the exported `tailwind.config.js`), TanStack Query 5, Radix UI primitives (listbox, combobox, dialog), Playwright 1, axe-core 4, Style Dictionary 4 for `build-tokens.mjs`. |
| `loyalty-shop-app` | Flutter 3 (the stable release at kickoff, pinned in `.fvmrc`; upgrades by review), Riverpod 2, go_router 14, dio 5, flutter_secure_storage 9, local_auth 2, firebase_messaging 15, qr_flutter 4, `loyalty_tokens` (git tag). |
| `loyalty-rep-app` | Same Flutter release, Riverpod 2, go_router 14, dio 5, flutter_secure_storage 9, drift 2, geolocator 13, camera 0.11, connectivity_plus 6, workmanager 0.5, `loyalty_tokens` (git tag). |

**Build order.** Each step ends with its listed suites passing and a demo
that a person can run. Until step 7, campaigns, settings and approvals are
created through the API with `scripts/seed.ts`.

| Step | Migrations | Modules | Must pass | Demo |
|---|---|---|---|---|
| 1. Tenancy, identity, master data, approvals, audit | 0001, 0002 | tenancy, identity, master-data, audit, `common/*` | `test:isolation` (tenancy and identity endpoints), maker-checker self-approval test | Two tenants created; a shop linked to both; tenant A cannot read tenant B |
| 2. Ledger | 0003 | ledger | `test:ledger` (invariants, idempotency, lots) | Seeded EARN, REDEEM, EXPIRE sequence; balances rebuild equal |
| 3. Rule engine and campaigns | 0004 | rule-engine, campaigns | `rule-engine/*`, `budget/*`, `stacking`, `grace`, `tier` | Seeded campaign simulated over a sample period |
| 4. Nightly intake, returns, notifications | 0005, 0008 (notification and inbox tables) | integration-hub, campaigns jobs, notifications | `split`, `returns`, `inbox`, `otp-limits` | A canonical CSV with three brands posts points; a push and an inbox item arrive |
| 5. E-voucher redemption and reconciliation | 0006, 0008 (support and reconciliation tables) | redemption, reporting, support | `redemption/*`, `pin`, `reconciliation/*` | Redeem against the fake partner, including PENDING; the 05:00 report is clean |
| 6. Shop app | none | `loyalty-shop-app` | widget and golden tests, CUJ 2 integration test | All 13 drawn screens on a device |
| 7. Admin screens and distributor portal | none | `loyalty-admin` | Playwright, axe, contrast, responsive | CUJ 4 end to end in the browser |
| 8. Physical gifts and other benefits | none (tables in 0006) | redemption gift orders and benefits | `gift-order` | A gift order through to delivery confirmation |
| 9. SFA (parallel track, may start after step 3) | 0007 (applies after 0002; it references no later table) | field-sales, `loyalty-rep-app` | `field-sync`, CUJ 6 integration test | Offline order synced once |
| 10. Tenant migration | 0009 | migration | `migration/*` | A sample old-system export dry-run, posted and compared |

### Target Files to Create/Modify

#### 0. Documents in this project (`.paul/`)

##### `.paul/` (Commit)

*   **Type / Scope**: Version control.
*   **Proposed Changes**: The `.paul/` folder is untracked today. Commit it
    before step 1, so that this spec, its companion files and the
    `opendesign/` export have a history.

##### `.paul/PLANNING.md` (Modify)

*   **Type / Scope**: Plan.
*   **Proposed Changes**: Add a header note saying the design is now governed
    by the spec. Correct every place it conflicts with the spec (line numbers
    are PLANNING.md lines today):

    | PLANNING.md lines | Says | Spec decision |
    |---|---|---|
    | 43, 55 | BullMQ on Redis Cluster for jobs | pg-boss on PostgreSQL (D4) |
    | 46, 153 | Redis distributed lock (Redlock) | PostgreSQL row locks in ascending account order (section 4) |
    | 46, 52 | Redis as cache and event bus | Events are pg-boss jobs in the same transaction (D4); Redis only for rate limits and sessions |
    | 20, 21, 228, 229, 235, 253 | Kubernetes cluster, 5,000 RPS, stress test | Container runtime with three deployments; load targets in the Verification Plan (Alternatives R and S) |
    | 81 | "Pause" at 100% budget | BUDGET_EXHAUSTED, separate from PAUSED (section 7) |
    | 128 to 133 | 5-step rule order | 7-step evaluation order (section 6) |
    | 136 to 149 | Single-table `point_ledger` | Double-entry postings (D3, section 4) |
    | 158 | Negative balance offset automatically | Negative balance blocks redemption; a support case after the set number of days (section 8) |
    | 170 | 5-second timeout, then automatic refund | 2.5-second timeout, then PENDING; refund only on confirmed failure (section 9) |
    | (previously listed) | Redis holds | `point_hold` rows in PostgreSQL |
    | (previously listed) | Hash including the rule ID | Idempotency keys per transaction type (section 4) |
    | (previously listed) | Pro-rata returns | Deduct from the points actually posted (section 8) |
    | (previously listed) | Week-14 nationwide go-live | Pilot gate first (Goal 1) |

#### 1. Repository `loyalty-api`

##### Repository root

`package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `nest-cli.json`,
`.eslintrc.cjs` (Create)

*   **Type / Scope**: Build configuration.
*   **Proposed Changes**: NestJS 11 on Node 22, TypeScript strict mode, with
    the `loyalty-api` dependencies from the pinned table above. Kysely gives
    explicit SQL and control of the transaction setting.
*   **Scripts** in `package.json`:

    | Script | Runs |
    |---|---|
    | `build` | `nest build` |
    | `test` | `vitest run` |
    | `test:isolation` | `vitest run test/isolation` against docker compose |
    | `test:ledger` | `vitest run test/ledger test/budget` (`LEDGER_RUNS=10000` in the nightly job) |
    | `test:e2e` | `vitest run test/e2e` against docker compose |
    | `lint:migrations` | `squawk migrations/*.sql` plus a check that rejects dropping or renaming a column |
    | `contract:check` | `oasdiff breaking` between the generated `openapi.json` and the last release tag |
    | `migrate` | `node-pg-migrate up` |
    | `seed` | `tsx scripts/seed.ts` |
*   **Coverage** (`vitest.config.ts`): branch thresholds of 90% for
    `src/modules/{ledger,rule-engine,redemption,integration-hub,campaigns}`
    and 75% for the rest. The run fails below them.

##### `docker-compose.yml` (Create)

*   **Type / Scope**: Local environment.
*   **Proposed Changes**:
    *   PostgreSQL 16 with three roles: `schema_owner` (owns every table, used
        only by migrations), `app` (no `BYPASSRLS`) and `platform_ops`
        (`BYPASSRLS`, own credentials).
    *   Redis 7 (rate limits and sessions only).
    *   MinIO for object storage, with object lock enabled.
    *   An SFTP server with one folder per test distributor.
    *   Fake UrBox and Got It servers (see `test/fakes`).

##### `infra/README.md` and `infra/` (Create)

*   **Type / Scope**: Infrastructure as code.
*   **Proposed Changes**:
    *   Start with a requirements file: managed PostgreSQL with HA, PITR and a
        read replica; a container runtime for three deployments; a write-once
        bucket; a managed Redis; an SFTP endpoint; secrets storage.
    *   The provider-specific modules are written after Open Question 8 is
        answered.

##### `src/main.ts`, `src/app.module.ts` (Create)

*   **Type / Scope**: Application entry.
*   **Proposed Changes**: One codebase, three run modes chosen by the
    `RUN_MODE` setting: `api`, `worker`, `scheduler`. Each loads only the
    modules it needs.

##### `src/common/tenancy/tenant-context.ts` (Create)

*   **Type / Scope**: Request and job scoping.
*   **Proposed Changes**:
    *   Every database transaction is opened through one helper. The helper
        runs `SELECT set_config('app.tenant_id', $1, true)` with the tenant
        from the authenticated token, or from the job's tenant. (`SET LOCAL`
        does not accept a bind parameter.)
    *   A transaction without a tenant is refused, except inside
        `platformOps(...)`.
    *   `platformOps(...)` takes a connection from a second pool that logs
        in as `platform_ops` with its own credentials. The `app` role is never
        a member of `platform_ops`, so no SET ROLE path exists. The wrapper
        writes an audit record.

##### `src/common/auth/` (Create)

*   **Type / Scope**: Authentication.
*   **Proposed Changes**:
    *   **Staff:** password (argon2 hash) plus a TOTP second factor.
    *   **Shops:** phone and a one-time code. Biometric re-login unlocks the
        refresh token held in the device's secure storage; it creates no new
        server credential.
    *   **Reps:** are `staff_user` rows with the Rep role. They log in with
        phone and a one-time code, then biometric re-login as for shops.
    *   **Distributors and partners:** OAuth client credentials, plus an HMAC
        signature over body, timestamp and nonce, with a 5-minute replay
        window. Distributor credentials belong to the platform
        `distributor_account` (see `schema.md`).
    *   **Tokens:**
        *   access token: JWT, valid 15 minutes;
        *   refresh token: opaque, valid 30 days, bound to a device ID,
            rotated on every use; reuse of a rotated token revokes the
            device's session;
        *   shop claims: `shop_identity_id`, `tenant_id`, `membership_id`;
        *   staff claims (including reps): `staff_user_id`, `tenant_id`,
            `roles`.
    *   **Brand switch:** `POST /v1/session/switch` with a `membership_id`
        the shop owns returns a new access token for that membership.
    *   **Redemption PIN:** 6 digits, stored as an argon2 hash on
        `shop_identity`. Five wrong entries lock redemption for 15 minutes.
        Reset by a new one-time code. The PIN is set on first redemption.
    *   Endpoints for all of the above are in `api.md` ("Identity and
        session").

##### `src/common/events/` (Create)

*   **Type / Scope**: Domain events.
*   **Proposed Changes**:
    *   `publish(trx, name, payload)` publishes an event as a pg-boss job on
        the same database connection and in the same transaction as the
        business change. It calls `boss.send(name, payload, { db })`, where
        `db` is an adapter whose `executeSql` runs on the open Kysely
        transaction `trx`. There is no outbox table and no relay process.
    *   Every queue is created with `boss.createQueue` when a worker starts.
    *   Events and their payloads (every payload also carries `tenant_id`
        and `correlation_id`):

        | Event | Payload |
        |---|---|
        | `LedgerPosted` | `txn_id`, `type`, `membership_id`, `points`, `campaign_id` |
        | `BudgetThresholdReached` | `campaign_id`, `percent` (80 or 100), `used`, `cap` |
        | `RedemptionIssued` | `redemption_id`, `membership_id`, `reward_id` |
        | `RedemptionPending` | `redemption_id`, `attempt` |
        | `RedemptionFailed` | `redemption_id`, `reason` |
        | `FileProcessed` | `file_id`, `distributor_account_id`, counts per line status |
        | `ReconciliationFailed` | `run_date`, `check`, `difference`, `sample_ids` |

##### `migrations/0001_platform.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**: Column-level DDL for this and every later migration
    is in `schema.md`.
    *   Roles `schema_owner`, `app` and `platform_ops`. Default privileges.
    *   Platform tables (no RLS): `tenant`, `shop_identity` (with the PIN
        hash and lockout columns, and the phone stored encrypted with a
        `phone_hmac` blind index), `staff_user`, `platform_operator`,
        `otp_challenge`, `refresh_token`, `platform_audit_record`. Later
        platform tables: `distributor_account`, `distributor_account_user`
        and `sku` (0002); `inbound_file`, `raw_line` and `file_report`
        (0005). `schema.md` lists all of them.
    *   `consent_record` is a tenant table (consent is given per brand), in
        0002.
    *   **RLS recipe, applied to every tenant table in 0001 to 0009:** owned
        by `schema_owner`; ENABLE and FORCE ROW LEVEL SECURITY; the policy
        `tenant_id = current_setting('app.tenant_id', true)::uuid`, which
        returns no rows when the setting is unset (section 3). `schema.md`
        lists every exempt platform table by name; a table missing from both
        lists fails `lint:migrations`.
    *   **Phone and voucher encryption:** phone numbers are normalised to
        E.164, then encrypted in the application with AES-256-GCM under a
        data key wrapped by the cloud key service (chosen with Open Question
        8). `phone_hmac` is HMAC-SHA256 of the E.164 number under a separate
        key; linking and rate limits match on it. Each value stores its
        `key_version`; rotation re-encrypts rows in a background job. Voucher
        codes use the same scheme without an index.

##### `migrations/0002_tenancy_and_master_data.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Platform tables `distributor_account`, `distributor_account_user` and
        `sku` (the platform catalogue).
    *   Tenant tables `tenant_settings`, `staff_role`, `shop_membership`,
        `membership_tier_history`, `consent_record`, `distributor` (the
        tenant's link to a platform `distributor_account`),
        `distributor_customer_map`, `sku_tenant_owner`, `territory`,
        `route_plan`, `approval`, `audit_record` (append-only).
    *   `approval` and `audit_record` are here, not in 0004 and 0008, because
        step 1 needs maker-checker and the audit log.
    *   Every tenant table has `tenant_id` first in its keys and follows the
        RLS recipe from 0001.

##### `migrations/0003_ledger.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Tables `ledger_account`, `ledger_transaction` (with
        `UNIQUE (tenant_id, idempotency_key)`), `ledger_posting` (partitioned
        by month), `account_balance`, `point_hold`, `point_lot` and
        `point_lot_consumption`.
    *   A check that the postings of each transaction sum to zero, run as a
        deferred constraint trigger.
    *   A trigger that rejects UPDATE and DELETE on transactions and postings.
    *   `app` has INSERT and SELECT only on `ledger_transaction` and
        `ledger_posting`. It also has UPDATE on `account_balance`,
        `point_hold` and `point_lot.remaining`.
    *   The first 13 monthly partitions are created here; the monthly job
        creates the next one (see the schedule table).

##### `migrations/0004_campaigns.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Tables `campaign`, `campaign_version` (immutable once approved),
        `campaign_rule` (the rule as JSONB, validated against the `Rule`
        type in the rule-engine entry), `exclusion_list`, `campaign_earned`
        (points earned per campaign, membership and cap window: the cap
        input), `over_budget_line` (with `recorded_seq`, the order in which
        lines were held back).

##### `migrations/0005_integration.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Platform tables `inbound_file`, `raw_line` and `file_report`: a file
        has no tenant until it is split.
    *   Tenant tables `staged_line`, `line_campaign_outcome`,
        `processing_report`, `outbound_delivery`.
    *   `staged_line.status` covers intake only:

        | Status | Means | Next |
        |---|---|---|
        | RECEIVED | Written by the split | VALID, INVALID |
        | VALID | Passed validation, customer mapped | (outcomes are per campaign) |
        | INVALID | Failed validation | DROPPED after the distributor resends |
        | UNMAPPED | Customer code not mapped | VALID when a mapping is added; UNMAPPED_EXPIRED after the tenant's window |
        | UNMAPPED_EXPIRED | Window passed with no mapping | none |
        | CONFLICT | Same invoice line with different content | VALID or DROPPED by a person |
        | WAITING_FOR_ORIGINAL | A return whose invoice is not posted yet | VALID when the invoice posts |
        | DROPPED | Rejected by a person or replaced | none |

    *   `line_campaign_outcome` holds one row per line and campaign, because a
        line can post for one campaign and be held for another. Its `outcome`
        is POSTED, OVER_BUDGET, DECLINED, NOT_ELIGIBLE_OVERLAP or
        NOT_ELIGIBLE_RULE, with the points and the ledger transaction ID.

##### `migrations/0006_redemption.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Tables `reward`, `reward_stock`, `redemption` (state machine column),
        `gift_order` and `partner_statement_line`.
    *   Voucher codes stored encrypted.

##### `migrations/0007_field_sales.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Tables `visit`, `check_in`, `sales_order` (with
        `UNIQUE (tenant_id, client_order_id)`), `posm_photo`.

##### `migrations/0008_support_and_reporting.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Tables `support_case`, `adjustment_request`, `reconciliation_result`,
        `notification_log`, `device_token`, `inbox_item` (one row per
        message shown in the shop app's Thông báo screen, with `read_at`).
        (`audit_record` moved to 0002.)

##### `migrations/0009_tenant_migration.sql` (Create)

*   **Type / Scope**: Schema.
*   **Proposed Changes**:
    *   Tables `migration_batch` (status DRAFT, VALIDATED, APPROVED, POSTED or
        REVERSED, with totals), `migration_row` (with match status),
        `migrated_voucher` and `parallel_run_result` (per shop per day).
    *   The `migration` ledger account is created per tenant by tenant
        creation (see "Account provisioning" in the ledger entry), not by
        this migration.

##### `src/modules/migration/`

`migration.module.ts`, `import.service.ts`, `dry-run.service.ts`,
`post-batch.job.ts`, `parallel-run.job.ts`, `cutover.service.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Import and match the old-system export.
    *   A dry-run with totals.
    *   A maker-checker approval, after which `post-batch.job.ts` writes the
        OPENING_BALANCE transactions through the Ledger module and keeps the
        original expiry periods.
    *   Copy unused vouchers into wallets.
    *   Daily side-by-side comparison against uploaded closing balances.
    *   Cut-over approval that switches on redemption for the tenant.

##### `src/modules/tenancy/`

`tenancy.module.ts`, `tenancy.service.ts`, `tenant-settings.service.ts`,
`tenant-settings.controller.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Creating and configuring tenants (platform operator only).
    *   Tenant settings: channels, outlet types, point value, expiry, tiers,
        branding, partner choice, legal exclusion list, feature switches, and
        the policy values in the table below.
    *   **Branding:** accent colour, logo and app name. The accent and its
        derived ladder (`tokens-map.md`) are checked on three pairs, and all
        three must pass before the change can be submitted:
        *   white text on the accent: at least 4.5:1;
        *   the accent on white: at least 3:1;
        *   the tint ink on the tint: at least 4.5:1.
    *   **Policy values** (defaults; the owner confirms them under Open
        Question 11):

        | Setting | Default | Range |
        |---|---|---|
        | Daily redemptions per membership | 3 | 1 to 20 |
        | Days of negative balance before a support case | 30 | 7 to 90 |
        | Unmapped-line retention | 30 days | 7 to 90 |
        | Return age limit | 180 days after the invoice | 30 to 365 |
        | Price tolerance against the list price | 5% | 0 to 20% |
        | Grace period after a campaign's end | 7 days | 0 to 14 |
        | Earn job concurrency (per tenant) | 2 | 1 to 8 |

    *   **Platform constants** (not per tenant; defaults for Open Question
        11):

        | Constant | Default |
        |---|---|
        | One-time code | 6 digits, valid 5 minutes |
        | One-time code limits | 3 per phone per 15 minutes; 10 per device per day |
        | PIN lockout | 5 wrong entries, then 15 minutes |
        | Check-in GPS accuracy | 30 m or better |
        | Report query statement timeout | 30 s |
        | API rate limit per tenant | 50 requests per second per client, burst 100 |
        | Queue alert | depth above 10,000 for 15 minutes, or more than 50 failed jobs in an hour |
    *   Changes go through maker-checker and the audit log.

##### `src/modules/identity/`

`identity.module.ts`, `shop-identity.service.ts`, `linking.service.ts`,
`staff.service.ts`, `roles.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Shop identity and the three linking routes from section 3, with
        consent recorded. The rep activation route (rep screen
        `06-kich-hoat`): the rep looks up the owner's phone in the brand's
        shop list (`phone_hmac` match), the shop receives a one-time code,
        the owner reads it to the rep, and the rep submits it. No match opens
        a link request for the brand to review.
    *   The brand-switcher endpoint (`GET /v1/me/memberships`). Each item
        carries the brand's accent, logo URL and app name.
    *   Staff users with per-tenant roles.
    *   A maker-checker guard that rejects self-approval.

##### `src/modules/master-data/`

`master-data.module.ts`, `shops.service.ts`, `distributors.service.ts`,
`sku.service.ts`, `mapping.service.ts`, `imports/` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Shop membership import (Excel and CSV) with per-row errors.
    *   Distributor customer-code mapping.
    *   Ownership of each SKU by a tenant.
    *   Territories and routes.
    *   When a new mapping is added, the matching UNMAPPED lines are queued
        again.

##### `src/modules/ledger/`

`ledger.module.ts`, `ledger.service.ts`, `accounts.ts`, `idempotency-keys.ts`,
`holds.service.ts`, `balance.query.ts` (Create)

*   **Type / Scope**: Module (the only writer of ledger tables).
*   **Proposed Changes**:
    *   One method per transaction type from section 4. Each takes the open
        transaction first and returns the posted (or existing) transaction:

        ```ts
        earn(trx, { membershipId, campaignId, lineId, points, explanation }): Promise<Txn>
        earnTopup(trx, { membershipId, campaignId, lineId, points, explanation }): Promise<Txn>
        returnDeduction(trx, { membershipId, campaignId, returnLineId, originalLineId, points }): Promise<Txn>
        redeem(trx, { membershipId, redemptionId, points }): Promise<Txn>   // converts a hold
        refund(trx, { membershipId, redemptionId }): Promise<Txn>
        expire(trx, { membershipId, runMonth }): Promise<Txn | null>
        adjust(trx, { membershipId, requestId, points, reason }): Promise<Txn>
        fundBudget(trx, { campaignId, points, requestId }): Promise<Txn>
        openingBalance(trx, { membershipId, batchId, rowId, points, expiresAt }): Promise<Txn>
        hold(trx, { membershipId, redemptionId, points }): Promise<Hold>
        releaseHold(trx, { redemptionId }): Promise<void>
        ```
    *   Each method locks its accounts in ascending ID order and inserts the
        transaction and its postings.
    *   **Points lots.** EARN, EARN_TOPUP and OPENING_BALANCE open a
        `point_lot` with its expiry date (OPENING_BALANCE keeps the carried
        date). REDEEM, EXPIRE and RETURN_DEDUCTION consume lots and record
        each use in `point_lot_consumption`:
        *   REDEEM and EXPIRE consume oldest-first by `expires_at`, then by
            lot ID;
        *   RETURN_DEDUCTION consumes the lots opened by its own original
            invoice line first, then oldest-first;
        *   held points stay in their lots and do not expire while held;
        *   a negative balance has no lot and never expires.
    *   **Account provisioning.** Each account is created in the same
        transaction as the event that needs it:

        | Trigger | Accounts | Created by |
        |---|---|---|
        | Tenant creation | `issuer`, `expired`, `adjustment`, `migration` | `tenancy.service.createTenant` |
        | Partner enabled for a tenant | `redeemed:{provider}` | `tenancy.service.enableProvider` |
        | First approval of a campaign version | `campaign_budget:{campaign_id}` | `campaigns.service.approveVersion` |
        | Membership creation | `shop_points:{membership_id}` | `identity.service.createMembership` |

        `ledger_account` has `UNIQUE (tenant_id, account_type, owner_ref)`,
        so a repeated provisioning call changes nothing.
    *   It updates the balance projection and creates the event jobs, all in
        one transaction.
    *   A duplicate key returns the existing transaction rather than raising
        an error.
    *   It exposes balance, held points and available points.

##### `src/modules/rule-engine/`

`evaluate.ts`, `types.ts`, `allocate.ts`, `recalculate-return.ts` (Create)

*   **Type / Scope**: Pure functions, no database access.
*   **Proposed Changes**:
    *   Evaluation order from section 6.
    *   `recalculate-return.ts` computes the points due after returns
        (section 8).
    *   Every result carries an explanation object that is stored on the
        ledger transaction.
    *   **Types** (`types.ts`), shared by the nightly run, simulation and
        returns:

        ```ts
        type Rule =
          | { kind: 'TIERED_SPEND'; tiers: { minAmount: number; points: number }[] }
          | { kind: 'FIXED_RATE'; pointsPerAmount: number; amountUnit: number }
          | { kind: 'SKU_BONUS'; skuIds: string[]; pointsPerUnit: number }
          | { kind: 'COMBO_BONUS'; skuIds: string[]; points: number }
          | { kind: 'TIER_MULTIPLIER'; multipliers: Record<Tier, number> }
          | { kind: 'CAP'; window: 'INVOICE' | 'DAY' | 'MONTH' | 'CAMPAIGN'; maxPoints: number };

        interface CampaignVersion { campaignId: string; version: number; rules: Rule[];
          scope: Scope; startsOn: string; endsOn: string; graceDays: number; stackable: boolean }
        interface EvaluateInput { campaignVersion: CampaignVersion; invoiceDate: string;
          lines: StagedLine[]; tierOnInvoiceDate: Tier; earnedSoFar: Record<CapWindow, number> }
        interface LineResult { lineId: string; points: number;
          status: 'EARNED' | 'NOT_ELIGIBLE_RULE' | 'CAPPED'; explanation: Explanation }
        interface Explanation { ruleIds: string[]; campaignVersion: number; baseAmount: number;
          basePoints: number; multiplier: number; capApplied: CapWindow | null;
          steps: { step: number; label: string; points: number }[] }
        ```

        The rule kinds are the ones in section 6. A new kind is a spec change.
        `tierOnInvoiceDate` is read from `membership_tier_history`;
        `earnedSoFar` from `campaign_earned`.
    *   **Rounding remainder.** Points are rounded down per line. For an
        invoice-level rule (tiered spend, combo), the leftover points from
        rounding go to the line with the largest pre-tax amount, and to the
        lowest line number on a tie. The per-line points are stored, and a
        return reverses the stored points of its line, so returns never
        depend on rounding again.

##### `src/modules/campaigns/`

`campaigns.module.ts`, `campaigns.service.ts`, `campaigns.controller.ts`,
`approval.service.ts`, `budget.service.ts`, `simulation.service.ts`,
`conflict-check.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Campaign lifecycle: DRAFT, PENDING_APPROVAL, APPROVED, ACTIVE,
        BUDGET_EXHAUSTED, PAUSED (manual only), ENDED, CLOSED, REJECTED.
    *   Approved versions are immutable. An edit creates a new version, which
        goes through approval again.
    *   Simulation runs the rule engine over a chosen invoice period, read
        from the read replica.
    *   A warning when a campaign overlaps another in time and scope.
    *   Budget funding and raises (BUDGET_FUND, then EARN_TOPUP for lines held
        back, paid in `recorded_seq` order).
    *   When budget used reaches 80%, alert the campaign's Trade Marketing
        Checker. At 100%, the campaign moves to BUDGET_EXHAUSTED, further
        lines go to `over_budget_line`, and Finance is copied (section 7).
    *   The over-budget decision queue (raise the cap or decline).
    *   **State transitions** (anything not listed is refused):

        | From | To | Trigger |
        |---|---|---|
        | DRAFT | PENDING_APPROVAL | Maker submits |
        | PENDING_APPROVAL | APPROVED | A checker who is not the maker approves |
        | PENDING_APPROVAL | REJECTED | Checker rejects, with a reason |
        | REJECTED | DRAFT | Maker edits (a new version) |
        | APPROVED | ACTIVE | Scheduler on the start date |
        | ACTIVE | BUDGET_EXHAUSTED | Budget used reaches 100% |
        | BUDGET_EXHAUSTED | ACTIVE | Cap raised or budget returned by a deduction, so budget is left |
        | ACTIVE, BUDGET_EXHAUSTED | PAUSED | Manual, maker-checker |
        | PAUSED | ACTIVE or BUDGET_EXHAUSTED | Manual resume; the state follows the budget |
        | ACTIVE, BUDGET_EXHAUSTED, PAUSED | ENDED | Scheduler on end date plus the grace period |
        | ENDED | CLOSED | Scheduler once the tenant's return age limit has passed after the end date; returns after that credit `issuer` (section 8) |

*   **Nightly earn and return jobs** (`jobs/earn.job.ts`,
    `jobs/return.job.ts`). Campaigns owns them; Integration Hub only stages
    lines.
    *   After the split and mapping for a tenant finish, Integration Hub
        enqueues one `earn` job per campaign that is ACTIVE or
        BUDGET_EXHAUSTED for that tenant.
    *   Singleton key `earn:{tenant_id}:{campaign_id}:{run_date}`, so a run
        is never processed twice for one campaign. Each job processes its
        campaign's lines in the fixed order from section 7, so one job owns
        that campaign's budget row.
    *   Jobs go to the queue `earn.{tenant_id}`. Each tenant has its own
        queue, worked with the tenant's earn job concurrency setting
        (default 2). This is the per-tenant limit from section 13.
    *   The last earn job of a tenant's run to complete enqueues
        `return:{tenant_id}:{run_date}`. The return pass therefore runs after
        every earn job for that run, and returns never race an earn pass.

##### `src/modules/integration-hub/`

`integration.module.ts`, `sftp-watcher.ts`, `batch-api.controller.ts`,
`parse.job.ts`, `validate.ts`, `split-by-tenant.job.ts`, `map-customers.ts`,
`report.service.ts`, `adapters/inbound/canonical-csv.adapter.ts`,
`adapters/outbound/{rest-order,portal-queue}.adapter.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**: The section 5 flow:
    *   The raw file is stored with its checksum in `inbound_file`, under the
        platform `distributor_account` that sent it. A portal upload is
        stored the same way as an SFTP file.
    *   It is parsed to `raw_line` rows (platform tables, no tenant yet).
    *   The split by tenant runs as `platform_ops`. It reads `raw_line`,
        resolves each SKU's owner through `sku_tenant_owner`, writes
        `staged_line` rows for each tenant (status RECEIVED), and discards
        lines whose SKU has no tenant on the platform without storing them
        (CUJ 5).
    *   Lines are validated and customers mapped to memberships, inside each
        tenant's context.
    *   A line that matches an earlier line's invoice key with different
        content gets status CONFLICT and goes to the conflict queue.
    *   Integration Hub then enqueues the earn jobs owned by Campaigns (see
        that module).
    *   A processing report is produced per distributor account.
    *   Outbound delivery covers SFA orders and gift orders.
*   **Inbound formats for the pilot:** the canonical CSV and the batch API
    only. The SAP, Lac Viet and Fast adapters are not built until Open
    Question 12 provides a sample export and field map for each.

##### `src/modules/redemption/`

`redemption.module.ts`, `catalogue.service.ts`, `redeem.service.ts`,
`pending-resolver.job.ts`, `gift-orders.service.ts`, `benefits/`,
`adapters/rewards/{urbox,gotit}.adapter.ts`,
`partner-reconciliation.job.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   The e-voucher state machine from section 9, with a 2.5-second partner
        timeout.
    *   Redemption needs the PIN (see `src/common/auth/`) and is refused when
        the membership has a negative balance or has reached its daily
        redemption limit.
    *   Stock: `reward_stock` is decremented with
        `UPDATE ... SET available = available - 1 WHERE reward_id = $1 AND
        available > 0`, in the same transaction as the hold. Zero rows
        updated means out of stock.
    *   PENDING redemptions are resolved by status lookups at 1, 5, 15, 30
        and 60 minutes after the timeout, then every hour until 24 hours,
        then a support case is opened. The points stay held throughout and
        are refunded only when the partner confirms failure.
    *   The gift order state machine, with cancellation (before packing) and
        refund.
    *   Benefit fulfilment adapters: not built until Open Question 12 gives
        each provider's format.
    *   **Partner statements:** `partner-reconciliation.job.ts` fetches and
        matches each partner's daily statement per tenant and writes the
        result. It is the only place statements are matched; the Reporting
        "Partners" check reads its latest result.

##### `src/modules/field-sales/`

`field-sales.module.ts`, `routes.service.ts`, `check-in.service.ts`,
`orders.service.ts`, `sync.controller.ts`, `targets.query.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   A day pack for offline use (`GET /v1/field/day-pack?date=`): route,
        shops, balances, targets and product list, with the `as_of` time of
        the data.
    *   Check-in validation: within 50 metres, GPS accuracy of 30 m or
        better, mock location refused, and the exception flow (reason and
        photo).
    *   Sync (`POST /v1/field/sync`): a batch of up to 100 records. Each
        record carries a `client_id`, a UUIDv7 created on the phone. The
        response has one result per record: ACCEPTED, DUPLICATE (with the
        original server ID; nothing is written again) or REJECTED (with an
        error code). The app retries only records with no result.
    *   Photos: the app asks for a presigned upload URL, then PUTs a JPEG of
        at most 2 MB to `tenants/{tenant_id}/field/{date}/{client_id}.jpg`.
    *   Order intake that accepts each `client_order_id` once.
    *   Target gap queries, derived as defined in section 6. Example app copy:
        "Còn 250.000 ₫ doanh số để nhận thêm 1.000 điểm" (250,000 VND more in
        sales earns 1,000 more points; the app uses the Vietnamese period as
        the thousands separator).
    *   Full request and response shapes are in `api.md` ("Field sales").

##### `src/modules/notifications/`

`notifications.module.ts`, `dispatcher.job.ts`,
`adapters/{sms,zalo-zns,fcm}.adapter.ts`, `templates/` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Vietnamese templates for points earned, points deducted (with the
        reason), campaign start and end, points expiring soon, voucher issued
        or pending, and gift status.
    *   Every push to a shop also writes one `inbox_item`, which the shop
        app's Thông báo screen lists (`GET /v1/inbox`) and marks read
        (`POST /v1/inbox/read-all`).
    *   Delivery log.
    *   Rate limits on one-time codes: 3 per phone per 15 minutes and 10 per
        device per day, counted in Redis by `phone_hmac` and device ID.

##### `src/modules/reporting/`

`reporting.module.ts`, `reconciliation.job.ts`, `reports.service.ts`,
`exports.controller.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   **Daily reconciliation per tenant**, with four checks:
        *   **Ledger against invoices** (the check Goal 1 depends on). For
            every `line_campaign_outcome` row with outcome POSTED, recompute
            the expected points from the line and the campaign version
            stored on its ledger transaction. Apply the same caps, and the
            budget cut recorded in `over_budget_line`. The total per line and
            campaign must equal the EARN plus EARN_TOPUP minus
            RETURN_DEDUCTION actually posted. Two more cases are flagged:
            *   a VALID staged line older than one nightly run that has no
                `line_campaign_outcome` row for a campaign whose scope
                covers it;
            *   a ledger entry with no staged line.
        *   **Balances.** Rebuild balances from postings and compare them
            with the projection.
        *   **Budgets.** Points issued per campaign must equal budget
            consumed.
        *   **Partners.** Reads the latest result of the Redemption module's
            `partner-reconciliation.job.ts`; it does not match statements
            itself.
    *   Mismatches raise an alert.
    *   Report queries run on the read replica with a 30-second statement
        timeout.
    *   Every export is written to the audit log.

##### `src/modules/support/`

`support.module.ts`, `cases.service.ts`, `adjustments.service.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   Cases linked to a ledger transaction or a redemption.
    *   Manual adjustment requests: a maker creates the request, a Finance
        checker approves it, and approval posts an ADJUSTMENT.

##### `src/modules/audit/`

`audit.module.ts`, `audit.interceptor.ts`, `archive.job.ts` (Create)

*   **Type / Scope**: Module.
*   **Proposed Changes**:
    *   An interceptor records every admin mutation and every export.
    *   A daily archive job copies records to the write-once bucket.

##### `src/scheduler/schedules.ts` (Create)

*   **Type / Scope**: Scheduled jobs.
*   **Proposed Changes**: All times are Asia/Ho_Chi_Minh. Every scheduled
    job uses the singleton key shown, so a repeated trigger does nothing.

    | Schedule | Job | Module | Singleton key |
    |---|---|---|---|
    | Daily 00:05 | Campaign start (APPROVED to ACTIVE) and end (to ENDED, then CLOSED) | campaigns | `lifecycle:{date}` |
    | Daily 02:00 | File cut-off, then intake for files received | integration-hub | `intake:{date}` |
    | Daily 03:00 | Unmapped lines past the retention window to UNMAPPED_EXPIRED | integration-hub | `unmapped-expiry:{tenant_id}:{date}` |
    | Daily 04:00 | Partner statement fetch and match | redemption | `partner-recon:{tenant_id}:{provider}:{date}` |
    | Daily 05:00 | Deadline check: every tenant's run finished | reporting | `deadline:{date}` |
    | Daily 05:15 | Reconciliation (four checks) | reporting | `recon:{tenant_id}:{date}` |
    | Daily 06:00 | Negative balance older than the tenant setting opens a support case | support | `negative:{tenant_id}:{date}` |
    | Daily 06:30 | Migration side-by-side comparison, for tenants in migration | migration | `parallel:{tenant_id}:{date}` |
    | Daily 23:00 | Audit archive to the write-once bucket | audit | `archive:{date}` |
    | Hourly | Low prepaid partner balance alert | redemption | `partner-balance:{provider}:{hour}` |
    | Monthly, 1st, 01:00 | EXPIRE run; create next month's `ledger_posting` partition | ledger | `expire:{tenant_id}:{month}` |
    | Quarterly, first day, 01:30 | Tier recalculation (at most one level up or down) | campaigns | `tier:{tenant_id}:{quarter}` |
    | Daily 01:00 | pg-boss job cleanup | worker | `cleanup:{date}` |

##### `src/observability/`

`otel.ts`, `metrics.ts` (Create)

*   **Type / Scope**: Telemetry.
*   **Proposed Changes**:
    *   The correlation ID is carried from file to line to job to transaction
        to notification.
    *   `tenant_id` is attached to every span and metric.
    *   Alert rules from section 13. Queue alert: depth above 10,000 for 15
        minutes, or more than 50 failed jobs in an hour (defaults, Open
        Question 11).
    *   Telemetry is exported over OTLP; the backend is chosen with Open
        Question 8.

##### `openapi/` and `scripts/publish-contract.ts` (Create)

*   **Type / Scope**: Contract.
*   **Proposed Changes**:
    *   The OpenAPI document is generated from controllers on each release
        tag, and must match `api.md`.
    *   It is published as `@loyalty/api-client` (TypeScript), together with
        a versioned `openapi.json` for Dart generation.
    *   Every path starts with `/v1`. Breaking changes require `/v2`, and the
        previous version is kept for 60 days.

##### `docs/integration/distributor-file-spec.md` (Create)

*   **Type / Scope**: Integration spec for distributors.
*   **Proposed Changes**:
    *   Canonical CSV columns and types, invoice types, the rules for returns
        and adjustments, and the time zone.
    *   Example files and the error codes.
    *   The 02:00 cut-off, SFTP folder layout and API batch endpoint.
    *   Authentication and signing.

##### `docs/integration/reward-provider-contract.md` (Create)

*   **Type / Scope**: Integration spec.
*   **Proposed Changes**:
    *   The `issue`, `status` and `statement` contract that any voucher partner
        must meet.
    *   Mapping notes for UrBox and Got It, filled in after Open Question 10
        is answered.

##### `docs/adr/0001` to `0006` (Create)

*   **Type / Scope**: Decision records.
*   **Proposed Changes**: One record each for D1 to D6, copied from this
    document with date and owner.

##### `docs/runbooks/`

`nightly-batch.md`, `redemption-pending.md`, `reconciliation-mismatch.md`,
`tenant-onboarding.md`, `tenant-migration.md` (Create)

*   **Type / Scope**: Operations.
*   **Proposed Changes**: Step-by-step on-call procedures, including how to
    reverse a bad batch with ADJUSTMENT transactions.

##### `test/` (Create)

*   **Type / Scope**: Tests.
*   **Proposed Changes**:
    *   `isolation/*.e2e-spec.ts`: for every endpoint and every job type, a
        tenant A token or job context must not read or write tenant B rows.
        This includes the multi-brand file split.
    *   `ledger/invariants.spec.ts`: property tests over random sequences of
        earn, return, redeem, refund, expire and adjust. They check that
        postings always sum to zero, that the projection equals the rebuild,
        and that held points are never spendable.
    *   `ledger/idempotency.spec.ts`: re-sent file, rule edit plus re-run,
        worker crash mid-batch, and the same redemption retried.
    *   `rule-engine/*.spec.ts`: tiers, fixed rate, SKU and combo bonuses,
        multipliers, caps, rounding and allocation, plus the CUJ 3 return
        case.
    *   `redemption/*.spec.ts`: against fake partners, covering success,
        confirmed failure, timeout then issued, and timeout then failed.
    *   `budget/*.spec.ts`:
        *   A campaign that reaches its cap gives the same final allocation on
            repeated runs.
        *   Lines after the cap land in `over_budget_line`.
        *   Raising the cap pays them in the recorded order.
        *   A return against a line that was cut at the cap never deducts more
            than was posted.
        *   A return against an ENDED campaign credits the `issuer` account.
    *   `reconciliation/ledger-vs-invoices.spec.ts`:
        *   An injected staged line that was never posted is flagged.
        *   A rule bug that over-pays one line is flagged.
        *   An orphan ledger entry is flagged.
    *   `isolation/storage-and-exports.e2e-spec.ts`:
        *   Tenant A cannot list, read or sign tenant B's object-storage
            paths or export files.
        *   A query run with no `app.tenant_id` set returns zero rows.
    *   `test/fakes/`: UrBox and Got It fakes with programmable latency and
        failure.
    *   `migration/*.spec.ts`:
        *   import totals equal posted totals;
        *   the same batch posted twice changes nothing;
        *   carried expiry periods expire on schedule;
        *   redemption stays blocked until cut-over;
        *   a negative carried balance blocks redemption.
    *   `load/`: k6 scripts for:
        *   a month-end batch (500,000 lines) for one tenant;
        *   the same batch for three tenants at once;
        *   the push spike.
    *   **Fixtures:** every worked example in the section 6 default rules
        table becomes a fixture in `test/fixtures/rules/`, with its stated
        inputs and points, used by the tests below.
    *   Further tests, one file each, with what each asserts:

        | File | Asserts |
        |---|---|
        | `ledger/lots.spec.ts` | REDEEM and EXPIRE consume oldest-first; a return consumes its own invoice's lots first; held points do not expire; a negative balance never expires |
        | `ledger/expiry.spec.ts` | The section 6 expiry examples; an OPENING_BALANCE lot expires on its carried date |
        | `rule-engine/tier.spec.ts` | Quarterly recalculation moves at most one level up or down; the rule uses the tier on the invoice date |
        | `rule-engine/grace.spec.ts` | An invoice dated within the campaign and received on grace day 7 earns; day 8 does not |
        | `rule-engine/stacking.spec.ts` | Two opted-in campaigns both pay; otherwise the earliest-started campaign wins and the other line outcome is NOT_ELIGIBLE_OVERLAP |
        | `rule-engine/remainder.spec.ts` | The rounding leftover goes to the largest pre-tax line, lowest line number on a tie |
        | `integration/split.spec.ts` | A three-brand file: lines for tenants A and B are staged; the third brand's lines are discarded and not stored anywhere (CUJ 5) |
        | `integration/returns.spec.ts` | A return before its invoice waits as WAITING_FOR_ORIGINAL, then posts |
        | `auth/pin.spec.ts` | Five wrong PINs lock redemption for 15 minutes; a one-time code resets it |
        | `auth/otp-limits.spec.ts` | The 4th code for one phone in 15 minutes is refused |
        | `approval/maker-checker.e2e-spec.ts` | Self-approval is refused for campaigns, adjustments, settings and the catalogue |
        | `redemption/gift-order.spec.ts` | Cancel before packing refunds the points; cancel after packing is refused |
        | `redemption/limits.spec.ts` | A negative balance and the daily limit both block redemption |
        | `field/sync.e2e-spec.ts` | The same `client_id` sent twice returns DUPLICATE with the first server ID; check-in beyond 50 m or with mock location is refused without the exception flow |
        | `notifications/inbox.spec.ts` | A push writes one inbox item; read-all marks every item read |
        | `e2e/cuj-1-to-6.e2e-spec.ts` | One test per critical user journey (CUJ 1 to 6), each asserting the end balances and statuses stated in that journey |

#### 2. Repository `loyalty-admin`

##### `package.json`, `next.config.mjs`, `tsconfig.json` (Create)

*   **Type / Scope**: Build configuration.
*   **Proposed Changes**: Next.js App Router, TypeScript strict mode, with
    `@loyalty/api-client` pinned and the `loyalty-admin` dependencies from
    the pinned table. Styling is Tailwind CSS, configured from the exported
    `opendesign/admin/tailwind.config.js` and the merged token CSS
    variables. Data fetching uses TanStack Query over `@loyalty/api-client`.
    The font is Be Vietnam Pro (400, 500, 600, Vietnamese subset), loaded
    with `next/font/google`.

##### `design-tokens.json`, `scripts/build-tokens.mjs`, `packages/loyalty_tokens/` (Create)

*   **Type / Scope**: Design tokens (single source).
*   **Proposed Changes**: As specified in `tokens-map.md`:
    *   `design-tokens.json` is merged from the three
        `opendesign/*/tokens.json` files (the "Achromatic ledger" admin sheet
        and the "Accent ladder" app sheet, section 14), using the name map in
        `tokens-map.md`. The old `color.primary` splits into `color.accent`
        and `color.action-primary`.
    *   The tenant layer receives only the accent hex, logo and app name.
        Every other tenant colour is derived from the accent with the OKLCH
        ladder in `tokens-map.md`, by the same function on web and in Dart.
    *   `build-tokens.mjs` (Style Dictionary) writes CSS variables and
        TypeScript, published as `@loyalty/design-tokens` (npm), and the
        Dart package `packages/loyalty_tokens/` (`pubspec.yaml`,
        `lib/tokens.dart`, `lib/ladder.dart`), released by the git tag
        `tokens-vX.Y.Z`.
    *   Light theme only for the first release.

##### `app/(platform)/tenants/...` (Create)

*   **Type / Scope**: Platform console.
*   **Proposed Changes**: Tenant creation and settings, platform operators,
    and the cross-tenant audit view.

##### `app/(tenant)/` (Create)

*   **Type / Scope**: Brand admin screens.
*   **Proposed Changes**: These screens. "Screen file" names the drawn
    screen in `.paul/design/opendesign/admin/`. A route marked "needs
    design" has no drawn screen and gets a design batch before it is built.

    | Route | Contents | Screen file |
    |---|---|---|
    | `dashboard` | points issued, redeemed and outstanding; budget use; late files; reconciliation status | `01-tong-quan` |
    | `campaigns` | list | `02-chien-dich` |
    | `campaigns/[id]/edit` | editor with rule builder using segmented rule-type cards; simulation result; budget | `03-soan-chien-dich` |
    | `approvals` | maker-checker queue for campaigns, adjustments, settings and catalogue | `04-phe-duyet` |
    | `intake` | files per distributor; processing reports; unmapped, conflict and invalid queues | `05-hoa-don-npp` |
    | `shops` | memberships, mapping, import | needs design |
    | `shops/[id]/ledger` | per-shop history with signed entries and explanation; properties rail | `06-so-diem` |
    | `reconciliation` | the four daily checks and their causes | `07-doi-soat` |
    | `rewards` | catalogue, stock, redemptions (including PENDING), gift orders | `08-doi-qua` |
    | `field` | routes, visits, check-in exceptions, orders | needs design |
    | `support` | cases, adjustment requests | `09-ho-tro` |
    | `reports` | exports | needs design |
    | `settings` | roles, users, branding with the three-pair contrast check, feature switches, policy values | `10-cai-dat` |
    | `migration` | upload old-system export, dry-run totals, approval, daily side-by-side differences, cut-over approval | needs design |

    The phone layout (390 px) of `dashboard` and `approvals` follows
    `12-di-dong`. Every other route must also pass the responsive gate from
    280 px, using the same pattern (menu button, actions at the bottom).
    The platform console (`app/(platform)/`) also needs design.

##### `app/(distributor)/portal/...` (Create)

*   **Type / Scope**: Distributor portal.
*   **Proposed Changes**:
    *   Drawn screen: `11-cong-npp`. A portal user belongs to the platform
        `distributor_account`, so one upload can carry several brands and is
        split like an SFTP file.
    *   Upload a file.
    *   View processing reports.
    *   Resolve unmapped customer codes (send a mapping request to the
        brand).
    *   An order queue (for distributors with no API).
    *   A gift order queue with status updates.

##### `components/` (Create)

*   **Type / Scope**: Component library.
*   **Proposed Changes**:
    *   Data table, ledger row, state badge (icon plus text), budget meter,
        and file status timeline.
    *   Listbox and combobox (no native select), approval panel, and
        properties rail.
    *   Every interactive element has all eight states: default, hover,
        focus, active, disabled, loading (if async), error (if input) and
        selected (if selectable).

##### `tests/` (Create)

*   **Type / Scope**: Tests.
*   **Proposed Changes**:
    *   Playwright flows for CUJ 4 (maker-checker plus budget) and the intake
        queues.
    *   Accessibility and contrast checks in the light theme (axe-core, and
        computed contrast in default, hover and focus). A dark theme is out
        of scope for the first release, matching the exported `DESIGN.md`
        files.
    *   A test that the settings screen rejects an accent failing any of the
        three pairs, including `#F2A7C3` (1.89:1 white on accent, from
        section 14a), and accepts `#b8336a`.

#### 3. Repository `loyalty-shop-app`

##### `pubspec.yaml`, `analysis_options.yaml` (Create)

*   **Type / Scope**: Build configuration.
*   **Proposed Changes**: The `loyalty-shop-app` dependencies from the
    pinned table, including:
    *   the Dart API client generated from the pinned `openapi.json`;
    *   `loyalty_tokens` as a git dependency:
        `git: { url: <loyalty-admin repo>, path: packages/loyalty_tokens, ref: tokens-vX.Y.Z }`;
    *   Be Vietnam Pro (400, 500, 600) bundled as an asset font, not
        downloaded at runtime; a golden test renders Vietnamese diacritics
        ("Đổi quà thất bại, điểm đã được hoàn") to catch missing glyphs.

##### `lib/features/`

`app_shell`, `auth`, `brand_switcher`, `home`, `history`, `rewards`,
`wallet`, `support`, `notifications`, `account`, `gift_orders` (Create)

*   **Type / Scope**: Screens. Each feature maps to the drawn screens in
    `.paul/design/opendesign/shop-app/`:

    | Feature | Screen files | Contents |
    |---|---|---|
    | `auth` | `01-dang-nhap` | Phone and one-time code login, then biometric login |
    | `brand_switcher` | `02-chon-nhan-hang` | A brand list built from the shop's memberships |
    | `home` | `03-trang-chu` | Balance card with progress to the next target, points expiring soon, active campaigns as "ways to earn" captions; first-morning and negative-balance variants |
    | `history` | `04-lich-su` | History grouped by day, with signed entries and the reason for each; empty state |
    | `rewards` | `05-doi-qua`, `06-doi-qua-dang-xu-ly`, `11-doi-qua-that-bai` | Catalogue and redemption with PIN; the PENDING state; the confirmed-failure state with points released |
    | `wallet` | `07-vi-qua` | Vouchers with QR or barcode |
    | `support` | `08-khieu-nai` | Complaint linked to a ledger entry |
    | `notifications` | `09-thong-bao` | Inbox with unread state and "mark all read" |
    | `account` | `10-tai-khoan` | Profile, linked brands, change PIN, forgot PIN (reset by one-time code), biometric toggle, sign out, app version |
    | `app_shell` | `12-loi-ket-noi` | Network error and stale-data states, shown over Trang chủ and Ví quà |
    | `gift_orders` | `13-don-qua` | Physical gift order timeline (six steps), cancel before packing |

*   **Proposed Changes**:
    *   An animated count-up of the balance when new points arrive (400 ms
        at most, off under reduced motion).

##### `lib/core/theme/` (Create)

*   **Type / Scope**: Theming.
*   **Proposed Changes**: The theme is built from `loyalty_tokens`. The
    tenant accent comes from the selected membership in
    `GET /v1/me/memberships`, and the rest of the ladder is derived on the
    phone with `loyalty_tokens`' `ladder.dart` (the same derivation as the
    web, `tokens-map.md`).

##### `test/`, `integration_test/` (Create)

*   **Type / Scope**: Tests.
*   **Proposed Changes**:
    *   Widget tests for every screen state: loading, empty, error, negative
        balance, PENDING redemption, confirmed failure, offline, unread
        inbox, PIN lockout and gift order cancel.
    *   Golden tests: one per drawn screen and state in the table above,
        compared with the `opendesign/shop-app/screens/` images at 390 x
        844. This is the UI gate named in section 14a.
    *   A token contrast unit test: every tenant ladder derived from the
        sample accents passes the three pairs in `tokens-map.md`.
    *   A test that redemption is blocked with a negative balance.
    *   An integration test for CUJ 2 against the fake partner.

#### 4. Repository `loyalty-rep-app`

##### `pubspec.yaml`, `analysis_options.yaml` (Create)

*   **Type / Scope**: Build configuration.
*   **Proposed Changes**: The `loyalty-rep-app` dependencies from the pinned
    table, including:
    *   the Dart API client generated from the pinned `openapi.json`;
    *   `loyalty_tokens` (same git dependency as the shop app);
    *   `drift` (local SQLite), `geolocator`, `camera`,
        `connectivity_plus`, `workmanager` (background sync);
    *   Be Vietnam Pro bundled as an asset font.

##### `lib/data/local/` (Create)

*   **Type / Scope**: Offline storage.
*   **Proposed Changes**:
    *   Drift tables for the day pack, plus outgoing visits, check-ins,
        orders and photos.
    *   Each record is sent with its client ID. The server accepts each
        client ID once.

##### `lib/features/`

`auth`, `route`, `check_in`, `shop_detail`, `orders`, `sync`, `activation`,
`gift_delivery` (Create)

*   **Type / Scope**: Screens, mapped to `.paul/design/opendesign/rep-app/`:

    | Feature | Screen file | Contents |
    |---|---|---|
    | `route` | `01-tuyen-hom-nay` | Today's route, offline banner |
    | `check_in` | `02-check-in` | Check-in with the 50 metre rule and the exception flow (reason and photo) |
    | `shop_detail` | `03-chi-tiet-diem-ban` | Balance, tier and target gap with the "as of" time, plus suggested products |
    | `orders` | `04-tao-don` | Order entry, saved offline |
    | `sync` | `05-dong-bo` | Sync queue with per-item status and retry |
    | `activation` | `06-kich-hoat` | Activate a shop at the counter: phone lookup, the owner's one-time code, and the no-match link request |
    | `auth` | needs design | Phone and one-time code login; reuses the shop app's `01-dang-nhap` pattern |
    | `gift_delivery` | needs design | Gift delivery confirmation (the shop's one-time code plus a photo) |

    POSM photo capture (the `posm_photo` table) has no screen and is not in
    the first release of the rep app.

##### `test/`, `integration_test/` (Create)

*   **Type / Scope**: Tests.
*   **Proposed Changes**:
    *   An offline order created, the app killed, then the order synced once
        with no duplicates (CUJ 6).
    *   Mock-location rejection.
    *   Check-in exception flow.
    *   Shop activation: a match sends a code and links the shop; no match
        opens a link request.
    *   A record answered DUPLICATE by the server is marked sent and never
        retried.
    *   Golden tests: one per drawn screen and state, at 390 x 844, against
        `opendesign/rep-app/screens/`.

### Verification Plan

Every gate below is **blocking** (it fails the build or the release) unless
it is marked advisory. Each repository has `.github/workflows/ci.yml` that
runs its gates on every pull request; the nightly and load runs are in
`.github/workflows/nightly.yml` in `loyalty-api`.

*   **Compilation/Build**:
    *   `pnpm build` in `loyalty-api` and `loyalty-admin`.
    *   `flutter build apk` in both app repositories, and `flutter build ipa`
        on a macOS runner with the signing secrets.
    *   `pnpm contract:check` in `loyalty-api` fails on a breaking change
        without a new `/v` version. Each app's CI fails when its pinned
        contract version is older than the oldest version the API still
        serves (read from the API's published version list).
*   **Unit Tests**:
    *   `pnpm test` in both TypeScript repositories.
    *   `flutter test` in both app repositories.
*   **Static Analysis and Linting**:
    *   `eslint` and `tsc --noEmit` in both TypeScript repositories.
    *   `flutter analyze` in both app repositories.
    *   `pnpm lint:migrations`: rejects any statement removing or renaming a
        column within the same release, and any table that is in neither
        the RLS list nor the platform list of `schema.md`.
*   **Isolation gate**: `pnpm test:isolation` in `loyalty-api`.
    Every endpoint and job type is run across two tenants, and any
    cross-tenant read or write fails the build.
*   **Ledger gate**:
    *   `pnpm test:ledger` in `loyalty-api`, covering the property tests,
        duplicate tests and budget tests.
    *   It runs nightly with 10,000 random sequences.
*   **Test Coverage Requirement** (set in `vitest.config.ts`):
    *   Ledger, rule engine, redemption, integration-hub and campaigns
        modules: at least 90% branch coverage.
    *   Everything else: at least 75%.
*   **E2E/Integration**:
    *   `docker compose up`, then `pnpm test:e2e` in `loyalty-api`, including
        `e2e/cuj-1-to-6.e2e-spec.ts`.
    *   The admin Playwright suite.
    *   The Flutter integration tests.
*   **Load**:
    *   A k6 month-end batch of 500,000 lines finishes within the 4-hour
        window on staging.
    *   A second run with three tenants at month end at the same time (1.5
        million lines in one database) also finishes within the window.
    *   The push-spike run, on staging, models the NFR: 30,000 shops of one
        tenant each open the app within 10 minutes and make the home-screen
        reads (`GET /v1/me/memberships`, `GET /v1/home`,
        `GET /v1/history?limit=20`). Those reads stay under 200 ms at the
        95th percentile.
    *   Staging is a prerequisite for the load gates; it is built after Open
        Question 8 is answered.
*   **UI gates (admin)**:
    *   WCAG 2.2 AA in the light theme: 4.5:1 for text and 3:1 for non-text,
        measured in default, hover and focus by the Playwright suite (axe-core
        plus computed contrast).
    *   No horizontal overflow at any width from 280 px up.
    *   No native select.
    *   Tenant accents tested against the three pairs in `tokens-map.md`.
*   **UI gates (apps)**: the golden tests and token contrast test in each
    app's `test/` entry.
*   **Migration gate (for a brand moving from another system)**:
    *   Dry-run totals per ledger account match the brand's last closing
        statement from the old system exactly.
    *   The side-by-side run shows 0 unexplained differences for the agreed
        period before cut-over approval. The period is 4 weeks by default
        and is set by the brand's Finance owner.
*   **Pilot exit criteria (Goal 1)**: the values below are proposals; the
    owner sets them with the pilot-gate decision (Stage 5 finding ZO-1).
    *   0 points of reconciliation difference for two consecutive weeks.
    *   At least 99% of the e-voucher redemptions started in the last 14
        pilot days end ISSUED within 24 hours. A PENDING redemption that later
        becomes ISSUED counts as a success; one that ends FAILED or still
        PENDING after 24 hours does not.
    *   A restore drill passed.
    *   All High and Critical penetration-test findings are fixed and
        retested.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
