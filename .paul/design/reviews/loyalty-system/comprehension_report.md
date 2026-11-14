# Stage 6: Comprehension Test

* **Target:** `.paul/design/specs/loyalty-system.md` (lines 1 to 1834, feature spec preset)
* **Reviewer:** egm-comprehension (fresh context, no document standard)
* **Date:** 2026-11-14

**What this proposes**

Loyalty System is a multi-tenant platform, owned by the builder, that
consumer goods and pharma brands in Vietnam use to reward the shops that
sell their products.

* **Points:** distributors send the previous day's sales and return invoices
  every night. A rule engine turns each line into points, held in an
  append-only double-entry ledger in PostgreSQL that enforces campaign
  budgets.
* **Spending:** shops redeem points for e-vouchers, physical gifts or other
  benefits.
* **Field sales:** reps use an offline app to check in at shops and take
  orders.
* **Scope:** the first release covers all six parts. It starts with a pilot
  for one brand. A brand leaving an older loyalty system can migrate with a
  side-by-side run.

**How the existing system works, per this document**

* **Distributors** export invoices from their own accounting systems (SAP,
  Lac Viet, Fast) in their own formats.
* **Brands** calculate trade promotions in spreadsheets and check budgets
  only after the money is spent.
* **Shops** cannot see their points.

The document also says the plan "copies an existing system that already
works". It never says what that system is, who runs it, or how it works, so
the one existing system the design is modelled on cannot be paraphrased.

---

## Findings

### Finding 1. Blocker. The copied system is never named or described

* **Scope:** Lines 50 and 69 to 71, Open Question 4 (line 153), Alternative D
  (line 857), section 15 (line 737 onward).
* **What is wrong:** The "existing system that already works" is the
  reference design, but the document never names or describes it. A reader
  cannot tell:
  * whether it is a competitor product, one brand's in-house programme, or
    "Newspage";
  * whether it is the "old system" that section 15 migrates from.
* **Why it matters:** Without it, a reader cannot judge what is copied, what
  is new ("what will Loyalty System do better?" is itself an open question),
  or why migration is a first-release feature.
* **Fix:** Add a short "Today" subsection:
  * say what is known about the copied system (owner, scope, which parts are
    copied);
  * say whether section 15's "previous system" means it;
  * mark the unknowns explicitly.

### Finding 2. Major. Three different behaviours when a budget runs out

* **Scope:** Goal 6 (lines 114 to 116), CUJ 4 (lines 234 to 237), section 6
  step 1 (line 509), section 7 (lines 527 to 542).
* **What is wrong:**
  * Goal 6 and section 7: new points stop, or the campaign auto-pauses.
  * CUJ 4: later invoices are "held for C to decide".
  * Section 7: the final posting is cut and the remainder goes to
    `over_budget_line`.
  * Section 6: a paused campaign's lines are dropped at the eligibility step.
    So after an auto-pause, it is unclear whether new lines are dropped or
    recorded for a decision.
  * The alert recipient also differs: Trade Marketing in Goal 6, Checker C
    in CUJ 4.
* **Fix:** Write one paragraph on the state after 100%: whether the campaign
  is PAUSED, where later lines go, and who is alerted. Align the CUJ, the
  Goal and section 6 with it.

### Finding 3. Major. "Target" is never defined

* **Scope:** Overview step 5 (line 29), CUJ 6 (lines 255 to 261), section 10
  (line 627), lines 1471 and 1712.
* **What is wrong:** "Target" is central to the rep's job, but it is
  described three different ways:
  * CUJ 6: a "campaign target" in VND that leads to "1,000 points";
  * line 1471: the "next reward level";
  * the shop app: "the next target".

  A reader cannot tell whether a target is a campaign spend tier, a sales
  quota a rep assigns, or a tier threshold. Nor can they tell who sets it, or
  how the "products that would close the gap" are chosen. No table holds a
  target.
* **Fix:** Define a target, say where it is stored, and say how the shortfall
  and the suggestions are computed.

### Finding 4. Major. Expiry and tier mechanics are never explained

* **Scope:** Goal 5, section 4 (EXPIRE, line 415), section 15 step 3 (line
  762), tenant settings "expiry" and "tiers".
* **What is wrong:**
  * **Expiry:** the document does not say which points expire, by what rule
    (for example, first in, first out by the month they were earned), or what
    an "expiry period" is. Migration "keeps original expiry periods" and
    depends on this unexplained model.
  * **Tiers:** it never says how a shop reaches or loses a tier, even though
    tiers drive the multipliers and can be bought as a benefit.
* **Fix:** Add a short subsection on the expiry model and on how tiers are
  assigned.

### Finding 5. Major. Project-specific terms are undefined, and there is no glossary

* **Scope:** Lines 16, 24, 36, 302, 339, 508, 517 and 857.
* **What is wrong:** These terms are used without definition:
  * TMA (never expanded);
  * D-1 and POSM (never explained);
  * NPP (glossed only once);
  * the campaign "grace period" (no length and no owner);
  * "B6" in "caps (B6)", an unlinked rule code that the brief notes is never
    defined, even in the original plan;
  * "Newspage".

  The brief recommended a glossary, and there is none.
* **Fix:** Add a glossary. Drop or define "B6". State who sets the grace
  period and its default length.

### Finding 6. Major. The visual direction depends on unexplained tooling

* **Scope:** Section 14 (lines 697 to 725), lines 1105 to 1106 and 1632.
* **What is wrong:** These are referenced but never explained or linked:
  * "the design-taste-frontend draw tool" and `draw.mjs`;
  * "sheets" that were "dealt", with seeds and flags;
  * "Direction A, Quiet ledger".

  As a result, the token values the admin builds from ("Achromatic ledger",
  "Accent ladder") cannot be reproduced or understood from this document.
* **Fix:** Link the tool, or list the resulting token values. Add one
  sentence explaining what a "sheet" and a "deal" are.

### Finding 7. Major. The gift order state machine is inconsistent

* **Scope:** Section 9, Physical gifts (lines 595 to 601).
* **What is wrong:**
  * FAILED is described as a final state, yet "FAILED twice" triggers a
    refund, and the retry path out of FAILED is never described.
  * Cancellation is allowed in CREATED and ACCEPTED but not in
    SENT_TO_DISTRIBUTOR, which sits between them. No reason is given.
* **Fix:** Draw the gift order state machine as a diagram, as section 9 does
  for e-vouchers, showing the retry transition and the states where
  cancellation is allowed.

### Finding 8. Major. "Before Sprint 2" has no calendar

* **Scope:** Goal 1 (line 79), Open Question 7 (line 157).
* **What is wrong:** "Before Sprint 2" assumes a sprint calendar. The
  document has none, and the overall timeline is still an open question, so
  a reader cannot tell when the deadline falls.
* **Fix:** Give a date, or a point relative to the build order, or link the
  sprint plan.

### Finding 9. Nit. The document lists itself as a file to modify

* **Scope:** Line 6, lines 1150 to 1154.
* **What is wrong:** The document is listed as a file to "Modify" and to be
  "replaced by this design document". It is also said to replace an "RFC
  copy" at the same path. This is circular.
* **Fix:** Keep only the note on line 6.

### Finding 10. Nit. Answered questions are not mapped to decisions

* **Scope:** Open Questions intro (line 148).
* **What is wrong:** The intro says questions 1, 2 and 6 were answered by D1,
  D2 and D5, while the decisions run from D1 to D6. A reader cannot tell
  which question each decision answered.
* **Fix:** Map each question to its decision explicitly.

### Finding 11. Nit. The 05:00 check is unexplained

* **Scope:** Lines 314, 684 and 1526.
* **What is wrong:** A 05:00 deadline check sits next to the 06:00 target,
  and the document never says why. It is an early warning an hour before the
  target.
* **Fix:** Add one clause saying so.

### Finding 12. Nit. Approver roles are unclear

* **Scope:** Line 659, line 1510.
* **What is wrong:** Maker-checker requires "a checker role". The role list
  has only Trade Marketing Checker, yet adjustments are approved by a
  "Finance checker".
* **Fix:** Say which roles can approve each item.

## Elephant notes (for the author)

* **The paraphrase matches the design's intent.** The one gap it exposes is
  Finding 1. That gap also appears in the brief as Open Question 4, and it
  ties to ZO-8 in Stage 5: migration was added because the brief assumed
  brands may move off an existing system, but the document never says what
  that system is.
* **Overlap with Stage 5:**
  * Finding 6 overlaps ZO-9, which recommends moving the visual tooling out
    of the architecture section.
  * Finding 2 is a sharper version of the budget problem in ZO-3. Simplifying
    budget processing to a single ordered pass should be done together with
    fixing the after-100% behaviour.
