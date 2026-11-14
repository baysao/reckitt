# Stage 8: Intermediate Zoom Out Review

* **Target:** `.paul/design/specs/loyalty-system.md` (full file; not edited since Stage 5)
* **Inputs:** `zoom_out_report.md`, `comprehension_report.md`, `critic_report.md`
* **Reviewer:** egm-zoom-out (fresh context), standard `zoom-out-standard.md`
* **Date:** 2026-11-14

## 1. Verdict on architecture

**The architecture is sound.** These choices hold up across all three earlier
stages, and no stage found a blocker against them:

* all money state in one PostgreSQL transaction (D2 to D4);
* idempotency keys defined per transaction type;
* holds written in the same transaction as the balance;
* a pure rule engine;
* PENDING on a partner timeout;
* returns that recalculate the invoice.

**What remains wrong:**

* Business rules in budget, returns and reconciliation are under-specified.
  These are correctness gaps in the core loop.
* Scope and altitude. The spec is a six-part plan, ready for brand migration
  and written down to the code-file level, for a pilot that exercises only the
  core loop.

**The Stage 7 blockers:** All three are gaps in the visual specification. They
do not block implementation planning for the backend.

**When planning can start:** After items 1 to 6 below are fixed, detailed
planning can begin, scoped to the core loop.

## 2. Must fix before implementation planning (priority order)

### 1. Budget exhaustion and processing order

* **Covers:** ZO-3, Comprehension F2, design-1-M6, M7 and M8.
* **Fix:** Rewrite sections 6 and 7 together:
  * Process each campaign's lines in one fixed order (invoice date,
    distributor, invoice number, line) from the start. Drop the 5% mode
    switch.
  * Make "budget exhausted" a separate state from PAUSED. Lines over the cap
    go to `over_budget_line`.
  * Name one person who is alerted.
  * Compute return deductions from the EARN plus EARN_TOPUP actually posted,
    not from the rule output.
  * State where returned points go when a campaign is ENDED or CLOSED.

### 2. Reconciliation against invoices

* **Covers:** design-1-M9.
* **Fix:** Add one check. Recompute the expected points from POSTED staged
  lines and their campaign versions, and compare the result with the EARN
  totals. Without this check, the pilot exit criterion in Goal 1 cannot be
  measured.

### 3. Product rules the rule engine needs

* **Covers:** design-1-M12, Comprehension F3 and F4.
* **Fix:**
  * Add one table of default rules covering:
    * the order in which points expire;
    * whether held or negative points expire;
    * how a shop gains and loses a tier;
    * whether two campaigns can stack on one invoice line.
  * Define "target" as a derived value: the next spend tier of an active
    campaign. It needs no new table. Use one wording for the target gap
    everywhere.
  * Any rule the owner cannot settle becomes an open question that blocks
    build step 3.

### 4. Row-level security fails closed

* **Covers:** design-1-M11, the database part only.
* **Fix:**
  * Turn on FORCE ROW LEVEL SECURITY.
  * Make the tables owned by a role other than the app role.
  * Cast `app.tenant_id` to its type, so that when it is unset the query is
    denied rather than returning every brand's rows.
  * Prefix object-storage paths and exports with the tenant.
  * Extend the isolation tests to cover storage and exports.

### 5. A scope boundary gated on the pilot

* **Covers:** ZO-1 and ZO-8. It also governs ZO-10 and the deferrals listed
  in section 3 of this report.
* **Owner decision.** Planning cannot be sized without it.
* **Fix:**
  * Add a stage gate. The core loop comes first: tenancy, ledger, rules,
    intake and returns, one voucher partner, the shop app and the admin.
  * Name the evidence from a signed partner that releases each later part:
    SFA, gifts, benefits, brand migration and identity linking.
  * Keep the OPENING_BALANCE transaction type and the `migration` account.

### 6. Remove the redundant outbox

* **Covers:** ZO-2.
* **Fix:** Publish events as pg-boss jobs inside the business transaction.
  This shapes the shared infrastructure, so fix it before planning starts.

### Cheap clarity fixes for the same pass

None of these changes the design.

* **Raw-file retention:** add its legal basis to Open Question 9
  (design-1-M10).
* **Accent contrast:** 4.5:1 for a text label on the accent colour; 3:1 for
  the accent against every surface, in light and dark (design-1-M1).
* **The copied system:** state what is unknown about it and link to Open
  Question 4 (Comprehension F1).
* **Glossary:** add one, and drop "B6" (F5, style-1-S6).
* **Risks table:** consolidate the risks already in the text into one table,
  with no new analysis (structural-1-S1).
* **Reuse table:** adopt a managed SFTP drop to object storage, and give a yes
  or no for pgaudit, XState, json-rules-engine and PowerSync (ZO-7).
* **Self-reference:** delete the entry where the spec lists itself (F9,
  style-1-S4).

## 3. Reject or defer

| Proposed remediation | Ruling | Reason |
|---|---|---|
| Shard the budget account (design-1-M8 option) | Reject | About 100,000 lines a night under one ordered pass per campaign needs no sharding. This is premature, the same mistake Alternative S rejects. |
| A state matrix for every screen with copy in every cell, a copy deck, idea sentences and the competitor test (design-1-B1, B2, M3) | Defer to a separate UI spec | Detailed screen design belongs in its own spec. The architecture spec keeps only the list of data conditions the API must expose (listed below this table). |
| Typeface, type scale, number formats, imagery plan (M2, M4) | Defer to the UI spec | Screen-level detail. |
| Generate more rejected visual sheets (M5) | Reject | It is busywork that only makes the list of rejections look balanced. |
| UI gate commands and widths (B3) | Defer to the UI spec | Keep one line here: the Flutter apps use golden tests plus a contrast check on the tokens, because the web render checks cannot run on them. |
| Gift-order state machine diagram and cancellation at SENT (F7, design-1-N1) | Defer under the gate | Fix when gifts are released. |
| PIN setup, reset and lockout (design-1-N4) | Defer | Settle it when redemption is planned in detail. |
| Tenant prefixes on cache keys (part of M11) | Moot if Redis is deferred (ZO-4) | Otherwise one line. |
| Monthly partitioning, read replica, managed Redis, gateway with a firewall (ZO-4) | Defer | Add them only when the k6 month-end run or the pilot shows the need. Until then, reports and simulation use a statement timeout on the primary database. |
| Rewrite every alternative to define options A, B and C (structural-1-S2) | Minimal fix only | Drop the "option A/B/C" references. Do not rewrite settled owner decisions. |
| Template heading form for target files, full tool paths (structural-1-S7, S8), missing modules in the file list (S4) | Moot | ZO-6 cuts the plan to one entry per module. Keep only the build-order correction: migration comes after Tenancy and Ledger, and SFA is shown as a parallel track. |
| Style nits (S7 to S11) | Apply when convenient | They block nothing. |

The data conditions the API must expose:

* the first morning, before any batch has run;
* a late distributor file;
* "as of" staleness;
* a negative balance;
* a PENDING redemption;
* redemption switched off.

## 4. Conflicts between stages, with rulings

### Visual specification

* **ZO-9:** move the visual specification out of this spec.
* **Against design-1-B1 to B3 and M1 to M5:** expand section 14 into a full
  screen specification.
* **Ruling: ZO-9 wins.**
  * Section 14 shrinks to three requirements: a tenant accent applied at
    runtime with the corrected contrast rule, a Vietnamese diacritics test,
    and a single token source.
  * The Stage 7 visual blockers move to the UI spec, where they are valid and
    should block that document.

### Budget processing

* **ZO-3:** process each campaign in one ordered pass.
* **Against design-1-M8:** choose among batching per invoice, one ordered
  pass, or sharding.
* **Ruling: ZO-3 wins.**
  * This also fixes the mismatch between per-invoice and per-campaign jobs.
    Earn jobs become per campaign. An invoice that spans campaigns posts once
    per campaign, under distinct keys; the key format already allows this.
  * Keep M8's month-end load test with N tenants. It is cheap, and the risk is
    real because all tenants share one 02:00 to 06:00 window.

### Implementation plan detail

* **ZO-6:** cut the implementation plan to module level.
* **Against structural-1-S4, S7 and S8:** polish the file-level plan.
* **Ruling: ZO-6 wins.** Polishing detail that is about to be deleted is
  waste.

### Gated modules

* **ZO-1 and ZO-8:** gate SFA, gifts and migration.
* **Against Stage 7:** state layouts for the side-by-side run, gift orders
  and rep-app staleness.
* **Ruling: the gate wins.** Specify those states when each module is
  released.

### Read replica

* **ZO-4:** defer the read replica.
* **Against:** the spec's "simulation reads the replica", and M11 cache
  isolation.
* **Ruling: ZO-4 wins.** During the pilot, simulation and reports run on the
  primary database with a statement timeout.

### Repositories and shared code

* **ZO-5:** one repository.
* **design-1-N2:** one shared package for scoping tokens to a tenant.
* **Ruling:** both point the same way. Duplicated, security-relevant
  brand-switcher code is a defect.
  * The owner rules on D6.
  * At minimum, fix the contradiction between delivering tokens by npm and
    by git tag, and share the brand switcher as one package.
  * A single repository would make that sharing free.

### The copied system

* **Comprehension F1** (blocker): name the copied system.
* **Ruling:** not an architecture blocker. The owner may not know, or may not
  be able to say. An explicit statement of what is unknown satisfies it.

### Owner decisions still challenged

* **Open challenges:** ZO-1, ZO-5, ZO-8, ZO-10 and design-1-N2.
* **Need an answer before planning is sized:** item 5 and the ZO-5 ruling.
* **Can be applied now:** all other must-fix items are internal, and can be
  applied without reopening a decision.
