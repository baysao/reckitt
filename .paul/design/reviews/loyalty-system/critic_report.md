# Stage 7: Critic Review (round 1)

* **Target:** `.paul/design/specs/loyalty-system.md` (lines 1 to 1835, feature spec preset)
* **Date:** 2026-11-14

**Reviewers.** All three completed. None failed and none needed a retry.

| Reviewer | Standards applied |
|---|---|
| egm-design | `feature-spec-standard`, `visual-design-standard` (the spec covers rendered app screens) |
| egm-structural | `feature-spec-standard` |
| egm-style | persona and house rules (no emoji, no dashes, no promotional adjectives) |

**Totals after removing duplicates:**

| Severity | Count |
|---|---|
| Blocker | 3 |
| Major | 21 |
| Nit | 14 |

Each item's ID is `<reviewer>-1-<n>`. Duplicates are merged under the first ID,
with the other sources listed.

**What the design critic approved:** the engineering core (ledger, idempotency
keys, holds and returns) and the depth of the alternatives.

**Where the blockers are:** all three are in the visual specification.

## Blockers

### design-1-B1. No idea sentence, competitor test or live thing for any surface

* **Where:** Section 14, lines 695 to 735.
* **What is wrong:** Section 14 names a direction ("Quiet ledger") and two
  generated sheets. It never states the idea for each screen in the form "on
  this screen, X becomes Y". "A calm financial record" would be just as true
  for any competitor's points app.
* **The live thing:** The coin count-up is the only candidate. It is not
  named as one, and it has no no-motion fallback and no asset source.
* **Rule:** Idea Rule (visual design standard).
* **Fix:** For each surface:
  * write one idea sentence built from things that belong to this subject: the
    signed per-invoice entry, the overnight distributor batch, the target gap;
  * run the competitor test against GrabCoins and KiotViet;
  * name the live thing, with its real data and its no-motion fallback.

### design-1-B2. No data states or interactive states are specified for any screen

* **Where:** Lines 1649 to 1661, 1673 to 1681, 1703 to 1720 and 1757 to 1770.
* **What is wrong:**
  * The admin route table lists contents only.
  * "Every interactive element has all eight states" is an assertion, not a
    specification.
  * No screen defines its loading, empty, partial, stale or error state. Shop
    app states appear only as test names.
* **Cases with no layout:**
  * the first morning, before any batch has run;
  * a late distributor file (yesterday's points missing);
  * the rep app's "as of" staleness;
  * the side-by-side run with redemption switched off;
  * a negative balance with redemption blocked.
* **Also missing:**
  * accessible names for icon-only controls (the brand switcher, the QR
    button);
  * the admin layout on a phone.
* **Rule:** States Rule (visual design standard).
* **Fix:**
  * Add a state matrix for each screen: rows are screen regions, columns are
    the five data states, and every cell has its copy.
  * Add the accessible names.
  * Define the admin layout below 768px.

### design-1-B3. No UI gate with an exit code, and none at all for the Flutter apps

* **Where:** Lines 1815 to 1819, 1689 and 1734.
* **What is wrong:**
  * The UI gates are prose ("Contrast and states pass", "Responsive from
    280px"), with no command, no widths and no production-build requirement.
  * Two of the three surfaces (the Flutter apps) have no visual gate. The spec
    does not say that the web tools cannot run on Flutter.
  * The token gates are not named, and no gate is tied to any claim.
* **Rule:** Gate Rule, plus the Token and Accessibility Gate (visual design
  standard).
* **Fix:**
  * Name the exact commands and the widths, and say they run on the production
    build.
  * Say that every FAIL is fixed, and every WARN is fixed or defended in one
    sentence.
  * For Flutter, say which checks cannot run, and name the weaker substitute:
    golden tests plus a contrast check on the tokens.
  * Name each token gate and the claim it owns.

## Majors

### Budget, returns and reconciliation logic

#### design-1-M6. Auto-pause contradicts holding over-budget lines

* **Also raised by:** comprehension Finding 2 (Stage 6).
* **Where:** Lines 237, 509, 530 to 532 and 541.
* **What is wrong:** At 100% the campaign auto-pauses, and the rule engine
  then drops a paused campaign's lines at the eligibility step. CUJ 4 holds
  the same lines for the checker. As written, raising the cap could never
  award the lines that were dropped.
* **Fix:**
  * Keep "budget exhausted" separate from PAUSED.
  * Send exhausted-budget lines to `over_budget_line`.
  * Use PAUSED only for manual pauses.
  * Name one person to alert.

#### design-1-M7. Return deductions use the wrong base after a budget cut

* **Where:** Lines 529 to 532 and 554 to 556.
* **What is wrong:**
  * "Original points" is not defined as the points actually posted. If the
    EARN was cut at the cap, recalculating from the rule output deducts points
    the shop never received.
  * RETURN_DEDUCTION credits the campaign budget even when the campaign is
    ENDED or CLOSED.
* **Fix:**
  * Compute deductions from the EARN plus EARN_TOPUP actually posted for each
    line.
  * Define where returned points go when the campaign is closed.

#### design-1-M8. Contention on the budget row and the shared nightly window are not modelled

* **Also raised by:** ZO-3 (Stage 5).
* **Where:** Lines 466, 430 to 431, 534 to 536, 1067 to 1070 and 1812.
* **What is wrong:**
  * Every EARN locks the same budget row, so "parallel per shop" runs one at a
    time anyway.
  * Earn jobs are per invoice and can span several campaigns, while the 5%
    mode is per campaign. The two splits are not reconciled.
  * The load test covers one tenant, while all tenants share one database in
    the same 02:00 to 06:00 window.
* **Fix:**
  * Choose one split: batch postings per invoice, process one campaign in a
    single ordered pass (ZO-3), or shard the budget.
  * Load-test N tenants together at month end.

#### design-1-M9. Reconciliation never compares the ledger with the invoices

* **Where:** Lines 86 to 94 and 1493 to 1497.
* **What is wrong:** All three reconciliation checks are internal. None would
  catch a staged line that was never posted, or a bug in a rule. Goal 1
  promises "ledger vs valid invoices".
* **Fix:** Recompute the expected points from POSTED staged lines and their
  campaign versions, and compare them with the EARN totals.

#### design-1-M12. Product rules that block the rule engine are still open

* **Also raised by:** comprehension Finding 4.
* **Where:** Sections 4 and 6.
* **What is wrong:** These rules are needed before the rule engine can be
  built, and none is settled:
  * the order in which points expire;
  * whether held points or negative balances expire;
  * how a shop gains and loses a tier;
  * whether two campaigns can both reward the same invoice line.
* **Fix:** Add a table of default rules with worked examples, or record each
  as an open question that blocks build step 3.

### Isolation and data

#### design-1-M10. CUJ 5 says the third brand's lines are "not stored", but the raw file keeps them

* **Where:** Lines 248 and 461.
* **What is wrong:** The raw distributor file, including other brands' lines,
  is kept as-is in write-once storage.
* **Fix:** Either state the legal basis and retention period for keeping the
  raw file, or strip the non-tenant lines before archiving. Add the question
  to Open Question 9.

#### design-1-M11. Isolation stops at PostgreSQL

* **Where:** Lines 98 to 100 and 1593 to 1595.
* **What is wrong:**
  * Cache keys, object-storage paths, exports and notifications sit outside
    row-level security.
  * The isolation tests cover only endpoints and jobs.
  * The spec does not specify FORCE ROW LEVEL SECURITY, which role owns the
    tables, or that `current_setting` is cast to the key type and refuses
    access when the setting is missing.
* **Fix:**
  * Prefix cache keys and storage paths with the tenant.
  * Specify FORCE ROW LEVEL SECURITY, the owning role and the cast.
  * Extend the isolation tests to the cache, storage and exports.

### Visual specification

#### design-1-M1. The 3:1 accent check is too weak, and it covers light mode only

* **Where:** Lines 715 to 717, 1344 and 1690.
* **What is wrong:**
  * The button label sits on an accent-coloured fill, so it needs a 4.5:1
    contrast ratio (WCAG 1.4.3). The 3:1 check covers marks only (WCAG 1.4.11).
  * The check is against white only, but the admin is also tested in dark
    mode.
* **Fix:**
  * Require 4.5:1 for the label on the accent.
  * Require 3:1 for the accent against every surface, in light and dark mode.
  * Derive the tints and the label colour from the tenant colour by a rule,
    and gate that rule.

#### design-1-M2. Typeface, colour roles and number formats are missing

* **Where:** Lines 707 to 735.
* **What is wrong:**
  * No typeface and no type scale.
  * "The main data element" is not identified on any admin screen.
  * Points and VND have no format (tabular figures, separators, the
    signed-entry style, the unit).
  * No time zone for the "as of" stamp.
  * No decision on dark mode for the apps.
* **Fix:** Add:
  * a candidate typeface with a fallback;
  * a type scale;
  * the accent placement on each surface;
  * a number-format table.

#### design-1-M3. No copy deck, and no claims argued for each screen

* **Also raised by:** style-1-S3 (the target-gap string).
* **What is wrong:**
  * There are no Vietnamese headlines, labels or empty-state copy.
  * The order of the home screen is not argued.
  * The target-gap string differs between line 259 ("to reach 1,000 points")
    and line 1471 ("to the next reward level").
* **Fix:**
  * Add a sample copy deck for each primary screen, for the owner to confirm.
  * Use one target-gap string.

#### design-1-M4. No imagery plan

* **Where:** The reward catalogue, wallet, gift orders, POSM photos and tenant
  logo.
* **What is wrong:** The spec does not say where images come from (partner
  feed, tenant upload or none), what shows when an image is missing, or how
  many pictures each screen holds.
* **Fix:** Classify each image slot by its source. Name the supplier and the
  missing-image state.

#### design-1-M5. The rejected visual alternatives are mostly straw men

* **Where:** Lines 718 to 725.
* **What is wrong:**
  * Five of the six rejected sheets are marketing-page directions. No
    app-type admin alternative was generated and rejected.
  * The spec does not say how the two base sheets (Achromatic ledger and
    Accent ladder) coexist in one token file.
* **Fix:**
  * Generate and reject at least one app-type admin sheet.
  * Specify which tokens the two sheets share and which they fork.

### Structure

#### structural-1-S1. The required "Risks & Mitigations" section is missing

* **Rule:** The feature spec standard's "Risks & Limits" clause and its
  Requirements list.
* **What is wrong:** Risk content is scattered across lines 67 to 75, 279 to
  283, section 13 and the NFRs.
* **Fix:** Add a "Risks & Mitigations" table between Alternatives and NFRs,
  with columns Risk, Impact, Mitigation and Owner or Open Question. Cover at
  least:
  * the shared database as the single point of failure;
  * distributor data quality;
  * the partner API (Q10);
  * legal and data residency (Q8, Q9);
  * the schedule (Q7);
  * no confirmed customer (Q3).

#### structural-1-S2. Rejections cite option letters that are never defined

* **Where:** Alternatives D, F, H, J, L and M. E, G, I, K and U also only say
  "The owner chose".
* **What is wrong:** Options A, B and C for D1 to D6 never appear in the spec,
  and their letters collide with the lettering of the Alternatives themselves.
* **Rule:** Alternatives Rule ("specific, documented reasons").
* **Fix:**
  * List the options for each decision in the decision table.
  * Rewrite each rejection to state the trade-off that decided it.

### Style

#### style-1-S1. Ungrounded evaluative adjectives

* **Where:** Lines 280, 732, 804 to 806, 849, 865 to 866, 916, 941 to 942, 972
  and 998.
* **What is wrong:** Each states a quality with no measure behind it ("Very
  high write capacity", "Mature, fast", "renders cleanly", and so on).
* **Fix:** Replace each with a checkable statement. The reviewer supplied the
  replacement text.
* **Fix for line 732:** The Vietnamese diacritics test becomes "no diacritic
  clipped or overlapping adjacent glyphs at 13 to 36px".

#### style-1-S2. "Dealt" is an unexplained metaphor

* **Also raised by:** comprehension Finding 6.
* **Where:** Lines 699 to 700, 715, 721 and 797.
* **What is wrong:** "Dealt" reads as card-game jargon, and "dealt with" can be
  read as "handled".
* **Fix:** Use "generated with the design-taste-frontend `draw.mjs` tool".

#### style-1-S3. One concept appears under several names

| Concept | Names used | Fix |
|---|---|---|
| Duplicate prevention | "duplicate key" and `idempotency_key` | Use "idempotency key" throughout |
| The person building this | "the builder" and "the owner" | Pick one |
| Kind of shop | "shop types" and "outlet types" | Pick one |
| "Migration" | Database schema changes, and also moving a brand's data in (section 15) | Rename the second "brand migration" |
| A customer | "tenant" and "brand" | Add one sentence: "a tenant is one brand" |

#### style-1-S4 and structural-1-S5. The spec lists itself as a target file

* **Also raised by:** design-1-N3 and comprehension Finding 9.
* **Where:** Lines 1150 to 1154 contradict line 6.
* **Fix:** Delete the entry and renumber the list from 1.

#### style-1-S5. The Overview says "mostly configuration" while Goal 5 says "no code change"

* **Where:** Line 65.
* **Fix:** "Onboarding a new brand requires configuration only (Goal 5)."

#### style-1-S6. Terms and abbreviations used without definition

* **Also raised by:** structural-1-S6 and comprehension Finding 5.
* **What is wrong:**
  * "(B6)" at line 517 points to nothing.
  * POSM, D-1, TMA, SFA, ZNS, HA, PITR and RLS are never expanded.
* **Fix:**
  * Drop "(B6)".
  * Expand each abbreviation on first use, or add a glossary.
  * The author must confirm what TMA and SFA stand for.

## Nits

| ID | What is wrong | Fix |
|---|---|---|
| style-1-S7 | The 05:00 job is called a "deadline check", but the deadline is 06:00. | Rename it "05:00 early-warning check". |
| style-1-S8 | "Mostly" is used as a hedge at lines 43 and 134. | Drop it, or state the proportion. |
| style-1-S9 | Filler at lines 428 and 1042. | Rewrite both. |
| style-1-S10 | "≥" at line 574, while "at least" is used everywhere else. | Use "at least". |
| style-1-S11 | Additional Resources and Future Improvements are H3 headings with no parent, and the provenance footer is not spec content. | The structural reviewer says the template places these H3s the same way, so this part is contested on the template's terms. |
| structural-1-S3 | Line 795 says "D1 to D5". The visual rejections sit outside Alternatives. | Change to "D1 to D6". |
| structural-1-S4 | Implementation order: the Migration module comes before Tenancy, Identity and Ledger, which it depends on. The build order leaves out migration, notifications, support, audit and reporting. SFA is numbered as step 9 although it runs in parallel. | Reorder the modules, add the missing ones, and show SFA as a parallel track. |
| structural-1-S7 | Target-file headings do not follow the template's `path (Create)` form. | Use the template form. |
| structural-1-S8 | The placeholder `<project>/design-tokens.json`, and `draw.mjs` given without a path. | Change to `loyalty-admin/design-tokens.json` and give the full tool path. |
| structural-1-S9 | Bold paragraphs act as headings ("Physical gifts", "Other benefits"), and lead-in punctuation is mixed. | Make them H4 headings and use one punctuation style. |
| structural-1-S10 | CUJ list formats are mixed, Goal 1 and the pilot exit criteria differ, and tables are nested inside lists. | Use one CUJ format, align Goal 1 with the exit criteria, and move the tables out of the lists. |
| structural-1-S11 | "(section 9)" in Open Questions is ambiguous, the link text on line 7 is a raw path, and the brainstorm findings are not linked. | Clarify the reference, give the link proper text, and add the link. |
| design-1-N1 | A gift order cannot be cancelled at SENT_TO_DISTRIBUTOR, although it can at the states before and after. | Give the reason, or allow cancellation until PACKED. |
| design-1-N2 | Tokens are delivered as an npm package but consumed as a "git dependency". This is a challenge to owner decision D6: the security-relevant brand switcher is duplicated in two apps. | Share the token-scoping logic as one package. Also raised by ZO-5. |
| design-1-N4 | The redemption PIN has no rules for setup, reset or lockout. | Add them. |

## Elephant notes

**Overlap with the earlier stages:**

* **Budget behaviour.** ZO-3, comprehension Finding 2, design-1-M6, M7 and M8
  all concern budget behaviour. They should be fixed together in one rewrite
  of sections 6 and 7.
* **The spec listing itself.** Raised four times (style-1-S4, structural-1-S5,
  design-1-N3, comprehension Finding 9). It is a one-line fix.

**Challenges to owner decisions:** design-1-N2 (on D6). Together with ZO-1, 5,
8 and 10 from Stage 5, these are for the owner to accept or contest.

**Where the blockers point:** All three blockers are in the visual
specification. The engineering spec has no blocker in this stage. The visual
blockers can be resolved in two ways:

1. Expand section 14 into a screen specification: idea, state matrix, copy,
   gates.
2. Move the visual specification out to a separate UI spec produced by the
   design lifecycle, as ZO-9 suggested.
