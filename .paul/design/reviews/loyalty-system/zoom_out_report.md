# Stage 5: Initial Zoom Out Review

* **Target:** `.paul/design/specs/loyalty-system.md` (lines 1 to 1834, feature spec preset)
* **Reviewer:** egm-zoom-out (fresh context), standard `zoom-out-standard.md`
* **Date:** 2026-11-14

## Context check

Passes:

* The objective, the problem hypothesis and the weak points of the framing
  are stated plainly (lines 40 to 75).
* The project is greenfield, so there is no codebase to search for reuse.
* Reuse findings below compare the spec against the candidates listed in
  `concepts_brief.md`.

## Findings

### ZO-1. Blocker. Scope is not tied to the pilot that is supposed to validate it

* **Where:** Goals (line 79), Build order (line 1134), Pilot exit criteria
  (line 1824), Alternative C (line 826).
* **What is wrong:** Goal 1 says the product is proven by one brand, one
  channel, one region, 2 to 4 distributors and 500 to 1,000 shops, and the
  exit criteria measure only ledger reconciliation and e-voucher success. Yet
  the build order delivers every module whether or not a design partner
  signs:
  * SFA;
  * physical gifts;
  * other benefits, each with its own fulfilment adapter (line 608);
  * the migration and side-by-side toolkit;
  * the multi-brand file split.
* **Why it matters:**
  * Roughly half the designed system is never exercised by the pilot that
    gates go-live.
  * Open Questions 3 (no design partner) and 7 (8 to 10 months against 14
    weeks) are unresolved, yet nothing in the plan changes if they resolve
    badly.
* **Recommendation:** This challenges the owner's full-platform decision on
  simplicity grounds. Keep the full design if the owner wants it, but add an
  explicit stage gate:
  * Build the core loop first: tenancy, ledger, rules, intake and returns,
    one voucher partner, the shop app and the admin.
  * Start SFA, gifts, benefits, migration and the cross-tenant split only
    after a design partner signs and supplies real rules.
  * For each deferred module, name the pilot evidence that releases it.

### ZO-2. Major. A redundant outbox layer

* **Where:** Section 2 (line 325), `src/common/outbox/` (line 1235).
* **What is wrong:** D4 already creates pg-boss jobs in the same transaction
  as the data, and pg-boss stores those jobs in PostgreSQL, so it is already
  a transactional outbox. A separate `outbox` table that pg-boss then
  "delivers" adds a second hop, a relay and a second cleanup path.
* **Recommendation:** Publish domain events as pg-boss jobs inside the
  business transaction, and drop the outbox table.

### ZO-3. Major. Two-mode budget processing is extra machinery with little benefit

* **Where:** Section 7 (line 533), campaigns module (line 1420).
* **What is wrong:**
  * Every EARN already locks the single `campaign_budget` account row (lines
    430 and 529). All earns for a campaign therefore run one at a time on
    that row, and parallel processing per shop buys little.
  * The scheduler then switches to an ordered single job at 5% remaining.
    That is a second code path, a switching rule and a test suite (line
    1607), all to make the last few points deterministic.
* **Recommendation:** Process each campaign's lines in one deterministic order
  from the start. A nightly batch of about 100,000 lines does not need
  parallelism within a campaign. This removes the mode switch.

### ZO-4. Major. Infrastructure added before any load is proven

* **Where:** Section 1 (line 300), section 4 (line 438), section 13 (line
  689), infra (line 1199).
* **What is wrong:** These are designed in for a pilot of at most 1,000 shops:
  * monthly partitioning of postings, with tiering of old partitions to
    cheaper storage;
  * a read replica for reports and simulation;
  * a managed Redis, which the diagram itself says is "nothing needed for
    correctness";
  * an API gateway with a WAF;
  * per-tenant concurrency limits.
* **Why it matters:** The spec rejected Alternative S because its sizing was
  not modelled, and these items carry the same flaw. Each one is extra
  infrastructure to run, monitor and pay for.
* **Recommendation:**
  * Launch on one PostgreSQL instance with HA.
  * Keep rate limits and sessions in PostgreSQL or in process.
  * Defer partitioning, the replica and Redis until the k6 month-end run or
    the pilot shows the need. Because `tenant_id` already leads every key,
    adding them later is cheap.

### ZO-5. Major. A challenge to owner decision D6: four repositories is heavy machinery for a team with no customer yet

* **Where:** D6 (line 277), Repository layout (line 1112), Alternative U (line
  1034).
* **What is wrong:**
  * D6 brings in a lot of supporting process:
    * private npm publishing;
    * two generated client pipelines;
    * a contract-compatibility CI job;
    * pinned versions across repos;
    * Flutter code duplicated on purpose (login, brand switcher, theme);
    * a design-token package owned by the admin repo and consumed by
      Flutter.
  * The token delivery is also inconsistent: an npm package at line 1117, a
    "git dependency at a tag" at line 1699.
* **Why it matters:** For one team building cross-cutting features (CUJ 6
  touches the API, the rep app and the admin), coordinating releases across
  four repos is real overhead with no isolation benefit yet.
* **Recommendation:** Use one repository, with a pnpm workspace for the
  TypeScript projects and a melos workspace for the two Flutter apps. The apps
  can then share login, theme and the generated client, and the publishing
  and pinning layer goes away. Split repositories later if team ownership
  requires it.

### ZO-6. Major. The Detailed Implementation Plan drops to code level

* **Where:** Lines 1166 to 1780.
* **What is wrong:**
  * It names individual files (`idempotency-keys.ts`, `dry-run.service.ts`,
    `balance.query.ts`, `conflict-check.ts`).
  * It fixes npm dependencies, docker-compose contents, Flutter package
    choices and coverage percentages per module.
* **Why it matters:**
  * This level of detail roughly doubles the document.
  * It locks in how the code is split into files before a single rule has
    been validated.
  * It will go stale on the first refactor.
* **Recommendation:**
  * Reduce it to one entry per module: responsibility, the tables it owns,
    its public interface and its tests.
  * Keep the schema migration list and the test gates.
  * Drop the file names.

### ZO-7. Major. Reuse candidates were neither adopted nor rejected

* **Where:** Section 5, integration-hub (line 1424), audit (line 1514), brief
  lines 326 to 339.
* **What is wrong:** The brief listed existing tools to evaluate, and the spec
  builds its own versions without comment:

  | Brief listed | Spec builds instead |
  |---|---|
  | SFTPGo or a managed SFTP transfer service | a custom `sftp-watcher.ts` |
  | pgaudit | an audit interceptor |
  | XState or a table-driven state machine | three hand-written state machines |
  | json-rules-engine or ZEN | its own rule engine |
  | PowerSync | its own offline sync |

* **Recommendation:** Add a short reuse table to the Alternatives section,
  saying what was adopted or rejected and why. At minimum, use a managed SFTP
  endpoint that drops files into object storage and starts parsing on that
  event. That removes the watcher process.

### ZO-8. Major. The migration toolkit is designed speculatively

* **Where:** Section 15 (line 737), Migration module, migration 0009, the
  admin `migration` route.
* **What is wrong:** A full workflow is designed in detail for a migrating
  brand that does not exist yet: import, dry run, maker-checker, voucher copy,
  daily side-by-side comparison and cut-over.
* **Recommendation:**
  * Keep the OPENING_BALANCE transaction type and the `migration` account.
    They are cheap and protect the ledger model.
  * Design the rest when a migrating brand signs, using its real export
    format.

### ZO-9. Nit. Visual direction is in the wrong place

* **Where:** Section 14 (line 695), Future Improvements (line 1105).
* **What is wrong:** These sit inside the architecture section:
  * generator seeds;
  * `draw.mjs` commands;
  * the table of rejected sheets;
  * a future marketing site.
* **Recommendation:**
  * Move them to the reference board or a separate design doc, and leave one
    link here.
  * Keep only the requirements that affect architecture:
    * a runtime tenant accent, checked for 3:1 contrast;
    * a Vietnamese diacritics test;
    * a single token source.

### ZO-10. Nit. A challenge to owner decision D1: shared shop identity has no pilot value

* **Where:** Section 3 (lines 346 to 391).
* **What is wrong:** The consent records, the linking flow and the platform's
  role as data controller pay off only once a second brand exists.
* **Recommendation:**
  * Keep the table split, because it avoids a later migration.
  * Build the linking and consent flows only when a second tenant signs.

## Overall verdict

**Sound and at the right altitude:**

* money state kept in one PostgreSQL transaction;
* duplicate keys defined per transaction type;
* the rule engine kept as a pure function;
* a partner timeout treated as unknown;
* returns recalculated.

The D2 to D4 choice of "everything in PostgreSQL" is the right simplicity
call, and the spec is honest about its cost.

**Where the problems lie:** scope and altitude, not correctness.

* The document designs, and plans files for, a six-part, four-repository,
  migration-ready platform, while its own Goal 1 admits there is no customer.
* The pilot would exercise only the ledger and e-voucher path.
* Several mechanisms add layers the chosen stack already provides: the
  outbox, the two-mode budget, Redis, partitioning and the read replica.

**Recommendation:** Approve the core architecture, and send the document back
for a revision that:

* adds a pilot-gated scope boundary;
* removes the redundant layers;
* cuts the implementation plan down to module level.

## Elephant notes (for the author)

* **ZO-1, ZO-5, ZO-8 and ZO-10 challenge owner decisions** (full platform,
  four repositories, migration toolkit, shared shop identity). The reviewer
  says so explicitly. These are for you to accept or contest, not for the
  agent to apply silently.
* **ZO-2, ZO-3 and the token-delivery inconsistency in ZO-5 are internal
  design issues.** They do not touch any owner decision and can be fixed
  without reopening one.
