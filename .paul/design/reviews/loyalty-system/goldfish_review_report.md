# Goldfish Annotated Review Report

Status: resolved (auto accept, 2026-11-14). 32 PROPOSE FIX items applied to the spec and three companion files (`specs/loyalty-system/api.md`, `schema.md`, `tokens-map.md`); 5 DECLINE items recorded, not fixed.

**Target:** `.paul/design/specs/loyalty-system.md` (lines 1293 to 2053,
Detailed Implementation Plan)

**Stage:** 9, Implementation Readiness. Source findings are in
[implementation_readiness_report.md](implementation_readiness_report.md).

## Tally

| Suggestion | Count | Items |
|---|---|---|
| PROPOSE FIX | 32 | S9-01 to S9-31, S9-32 |
| ESCALATE | 0 | |
| CONTEST | 0 | |
| DECLINE | 5 | S9-33 to S9-37 |

**No contests.** I checked each Blocker against the text. The two
contradictions are real:

*   **S9-03:** line 1606 against lines 1614 and 1624.
*   **S9-08:** line 1300 against line 1915.

The Blockers are not wording problems. They are missing design detail.

## How the large fixes are placed

S9-01 (API), S9-02 (schema) and S9-07 (token map) would add several hundred
lines each. I propose three companion files beside the spec. The plan links
each one from the section it completes:

| File | Holds | Fixes |
|---|---|---|
| `specs/loyalty-system/api.md` | Endpoint table per module, `/v1` prefix, error envelope, cursor pagination, auth per route | S9-01, S9-11, S9-12, S9-19 |
| `specs/loyalty-system/schema.md` | Column-level DDL for every table, RLS recipe, roles, lots, tier history, per-campaign line outcome | S9-02, S9-05, S9-13, S9-15, S9-17 |
| `specs/loyalty-system/tokens-map.md` | Old name to merged name for all three surfaces, tenant ladder derivation, Dart distribution | S9-07, S9-08 |

Everything else is an in-place edit to the plan.

## Prioritized Findings & AI Suggestions

### [S9-06] [`codebase-details`, `implementation-readiness`] - Severity: High
*   **Affected Scope:** [Lines 1530, 1906, 2038](../../specs/loyalty-system.md#L1530) (tenancy settings, admin tests, UI gates)
*   **Discrepancy Description:** The accent is checked only at 3:1 on white. Every `DESIGN.md` also requires 4.5:1 for white text on the accent.
*   **Rationale:** An accent that passes 3:1 can fail WCAG 1.4.3 on the primary button label.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** The plan contradicts the exported design files that it cites.
*   ***Proposed Edit:***
    *   Location: lines 1530, 1906, 2038.
    *   Change: "checked for 3:1 contrast on white" becomes "checked on three pairs, and all three must pass:
        *   white text on the accent, at least 4.5:1;
        *   the accent on white, at least 3:1;
        *   tint ink on the tint, at least 4.5:1."
    *   Change: the admin test "rejects an accent that fails any of the three pairs, including `#F2A7C3` (1.89:1, from section 14a)."

### [S9-03] [`implementation-readiness`, `codebase-details`] - Severity: High
*   **Affected Scope:** [Lines 1606 to 1625](../../specs/loyalty-system.md#L1606) (campaigns, integration-hub)
*   **Discrepancy Description:** The earn job has two owners and two concurrency models.
*   **Rationale:** A per-membership key lets two jobs post against one campaign budget, which breaks the ordered pass in section 7.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Section 7 decided one ordered pass per campaign. The integration-hub line is the error.
*   ***Proposed Edit:***
    *   **Move the files:** `earn.job.ts` and `return.job.ts` move from integration-hub to `src/modules/campaigns/jobs/`. Integration Hub ends at "lines mapped and staged", then enqueues one `earn` job per active campaign of the tenant.
    *   **Singleton key:** `earn:{tenant_id}:{campaign_id}:{run_date}`, so a run is never processed twice.
    *   **Returns:** the return pass for a tenant runs after every earn job of that run has finished. It is enqueued by the last earn job to complete, with the key `return:{tenant_id}:{run_date}`.
    *   **Per-tenant concurrency:** one pg-boss queue per tenant (`earn.{tenant_id}`), with `teamSize` and `teamConcurrency` set from tenant settings. The default is 2.
    *   **Remove:** the per-membership line (1624).

### [S9-01] [`implementation-readiness`, `codebase-details`] - Severity: High
*   **Affected Scope:** [Lines 1299 to 1753](../../specs/loyalty-system.md#L1299) (every controller, `openapi/`)
*   **Discrepancy Description:** Only 2 endpoints are named. There is no version prefix, error model or pagination.
*   **Rationale:** Three client repos depend on this contract.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Valid. The OpenAPI file should be generated from an agreed table, not the other way round.
*   ***Proposed Edit:***
    *   **Create `specs/loyalty-system/api.md`.** For each module, list the method, the path under `/v1`, the caller (shop, rep, staff role, distributor or partner), the request fields, the response fields and the error codes.
    *   **One error envelope:** `{ code, message, details[], request_id }`.
    *   **Pagination:** cursor based, with `?cursor=&limit=` (max 100).
    *   **Link it from the plan:** add one line under "Dependency rules": "The endpoint contract is `api.md`; the generated OpenAPI file must match it, checked in CI."

### [S9-02] [`implementation-readiness`, `codebase-details`] - Severity: High
*   **Affected Scope:** [Lines 1425 to 1503](../../specs/loyalty-system.md#L1425) (migrations 0001 to 0009)
*   **Discrepancy Description:** The migrations give table names only. The lot, tier-history and earned-so-far sources are missing.
*   **Rationale:** Expiry, returns, tier-at-invoice-date and cap windows cannot be built.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Valid. The default rules in section 6 depend on lots.
*   ***Proposed Edit:*** Create `specs/loyalty-system/schema.md` with column-level DDL for every table. It adds these to 0003:
    *   `point_lot (tenant_id, lot_id, membership_id, source_txn_id, campaign_id, points, remaining, expires_at)`;
    *   `point_lot_consumption (tenant_id, lot_id, txn_id, points)`.

    It adds to 0002:
    *   `membership_tier_history (tenant_id, membership_id, tier, valid_from, valid_to)`.

    It adds to 0004:
    *   `campaign_earned (tenant_id, campaign_id, membership_id, window_start, points)`, which supplies the cap windows.
    *   `campaign_rule.rule` is JSONB, validated against the rule union in S9-04.

    The ledger entry in the plan gains one line: "EARN and EARN_TOPUP open a lot. REDEEM, EXPIRE and RETURN_DEDUCTION consume lots oldest-first, and a return consumes the lots of its own invoice first. OPENING_BALANCE opens a lot with the carried expiry date."

### [S9-04] [`implementation-readiness`] - Severity: High
*   **Affected Scope:** [Lines 1576 to 1586](../../specs/loyalty-system.md#L1576) (rule-engine)
*   **Discrepancy Description:** The input, output and explanation types and the remainder rule are undefined.
*   **Rationale:** This is the shared contract for live runs, simulation and returns.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Valid.
*   ***Proposed Edit:***
    *   **Add TypeScript definitions to the rule-engine entry:**
        *   `EvaluateInput { campaignVersion, lines: StagedLine[], tierOnInvoiceDate, earnedSoFar }`;
        *   `Rule` as a union of the rule types in section 6;
        *   `LineResult { lineId, points, status, explanation }`;
        *   `Explanation { ruleId, ruleVersion, base, multiplier, capApplied, steps[] }`.
    *   **Remainder rule:** points are rounded down per line. The leftover from an invoice-level rule goes to the line with the largest pre-tax amount, and lowest line number on a tie. Returns reverse the stored per-line points, so the result does not depend on the rounding.

### [S9-05] [`codebase-details`, `implementation-readiness`] - Severity: High
*   **Affected Scope:** [Lines 1437 to 1471, 1620, 1879 to 1887](../../specs/loyalty-system.md#L1437)
*   **Discrepancy Description:** Pre-split intake rows have no tenant, but they sit under FORCE RLS. Multi-brand distributors and portal users have no platform record.
*   **Rationale:** The `app` role cannot insert pre-split rows, so the core intake flow does not work.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Valid. Section 5 runs the split as `platform_ops`, but the tables that split reads are not named as platform tables.
*   ***Proposed Edit:***
    *   **Platform tables (no RLS):**
        *   `distributor_account`, with credentials, SFTP folder and portal users;
        *   `inbound_file`;
        *   `raw_line`;
        *   `sku`, the platform catalogue (`sku_tenant_owner` already implies this).
    *   **Tenant tables:** `distributor` (the per-tenant link to `distributor_account`), `distributor_customer_map` and `staged_line`. The tenant split writes the `staged_line` rows.
    *   **Portal users:** a portal user belongs to the `distributor_account`. An upload is made at platform level and split like an SFTP file.

### [S9-07] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1844 to 1852, 1940 to 1942](../../specs/loyalty-system.md#L1844)
*   **Discrepancy Description:** The token names collide: `color.primary` means the accent in the apps but ink in the admin. The tenant ladder derivation and the delivery of the accent to clients are not given.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Create `specs/loyalty-system/tokens-map.md`.** It maps every name in the three `theme.css` and `tokens.json` files to one merged name:
        *   `color.accent`, `color.accent-hover`, `color.accent-active`, `color.on-accent`, `color.tint`, `color.tint-ink`, `color.tint-border`;
        *   `color.action-primary`: the admin ink, or the accent in the apps, set per surface;
        *   `motion.duration.*`;
        *   `font.size.*`.
    *   **Ladder derivation in OKLCH:**
        *   hover is L minus 0.05;
        *   active is L minus 0.10;
        *   the tint is L 0.97 with C 0.02;
        *   the tint ink is L 0.30;
        *   the tint border is L 0.87.

        Every derived value must pass S9-06.
    *   **Delivery:** the accent, logo URL and app name come in `GET /v1/me/memberships`.
    *   **Source files:** the merge source is the three `opendesign/*/tokens.json` files, not the sheet names.

### [S9-08] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1300, 1852, 1915, 1959](../../specs/loyalty-system.md#L1300)
*   **Discrepancy Description:** An npm package is listed as a Flutter git dependency.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Generated Dart package:** `loyalty-admin` also generates `packages/loyalty_tokens/` (a pubspec plus `lib/tokens.dart`).
    *   **Flutter dependency:** both apps take it as `git: { url: loyalty-admin, path: packages/loyalty_tokens, ref: tokens-vX.Y.Z }`.
    *   **npm:** carries only the CSS and TypeScript output.

### [S9-09] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1299, 1311, 1353 to 1365, 1838 to 1842, 1910 to 1917, 1954 to 1962](../../specs/loyalty-system.md#L1353)
*   **Discrepancy Description:** Dependencies are unchosen or unpinned.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Add a pinned dependency table per repo, by name and major version.
    *   **API:**
        *   NestJS 11, Kysely with kysely-codegen, pg-boss 10;
        *   node-pg-migrate for the raw `.sql` files;
        *   Vitest with coverage-v8;
        *   ioredis, the AWS SDK v3 S3 client, ssh2-sftp-client;
        *   argon2, otplib, jose;
        *   firebase-admin;
        *   SMS and Zalo ZNS through a thin HTTP adapter.
    *   **Admin:**
        *   Next.js 15, Tailwind 4 (the exported `tailwind.config.js` is the input);
        *   TanStack Query;
        *   Radix primitives for the listbox and combobox.
    *   **Flutter:**
        *   pinned to one 3.x release;
        *   Riverpod and go_router;
        *   dio and flutter_secure_storage;
        *   qr_flutter, connectivity_plus, workmanager (rep app);
        *   openapi-generator `dart-dio`.
    *   **Remove line 1299's "Dart client source":** each app generates its own client.

### [S9-10] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1860 to 1887, 1919 to 1936, 1973 to 1986](../../specs/loyalty-system.md#L1860)
*   **Discrepancy Description:** Screens and plan items do not map to each other.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Shop features:** add `notifications/` (09), `account/` (10) and `gift_orders/` (13), and map failed redemption (11) and offline (12) as states of `redeem/` and `app_shell/`.
    *   **Rep features:** add `activation/` (06).
    *   **Admin routes:** add a "Screen file" column to the route table. `approvals` gets its own route (04), `shops/[id]/ledger` is 06, reconciliation is 07, and 12 is the phone layout of 01 and 04.
    *   **Routes with no screen:** `shops`, `field`, `migration`, the platform console, rep login, gift delivery and POSM photos are marked "needs a design batch before build".

### [S9-11] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1406 to 1416](../../specs/loyalty-system.md#L1406) (auth)
*   **Discrepancy Description:** The plan does not settle the PIN, the token format, the second factor, the biometric credential or the rep identity.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Staff:** a TOTP second factor.
    *   **Access tokens:** JWT valid for 15 minutes. Refresh tokens are opaque, rotate on use, last 30 days, and are bound to the device.
    *   **Biometric re-login:** unlocks the refresh token kept in secure storage.
    *   **Brand switch:** `POST /v1/session/switch` returns a token scoped to the new membership.
    *   **Reps:** are `staff_user` rows with the Rep role and log in with a one-time code.
    *   **PIN:** 6 digits, stored as an argon2 hash on `shop_identity`. Five failures lock it for 15 minutes. It is reset by a one-time code.
    *   **Shop tokens:** carry `shop_identity_id`, `tenant_id`, `membership_id`.
    *   **Staff tokens:** carry `staff_user_id`, `tenant_id`, `roles`.

### [S9-12] [`implementation-readiness`] - Severity: Medium
*   **Affected Scope:** [Lines 1662 to 1673](../../specs/loyalty-system.md#L1662) (notifications)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **New table:** `inbox_item (tenant_id, membership_id, kind, payload, created_at, read_at)`.
    *   **Endpoints:** `GET /v1/inbox`, `POST /v1/inbox/read-all`.
    *   **Writes:** every push also writes one inbox item.

### [S9-13] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1371, 1402 to 1456](../../specs/loyalty-system.md#L1402)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Changes to 0001:
    *   **Roles:** create `schema_owner`, `app` and `platform_ops`.
    *   **`platform_ops`:**
        *   it is reached through a separate connection pool with its own credentials, never by SET ROLE from `app`;
        *   it has BYPASSRLS;
        *   it is used only inside `platformOps(...)`.
    *   **One rule for every tenant table in 0002 to 0009:** owned by `schema_owner`, with ENABLE and FORCE ROW LEVEL SECURITY and the standard policy.
    *   **Exempt platform tables:** list them by name.
    *   **0003:** INSERT and SELECT only applies to `ledger_transaction` and `ledger_posting`. `account_balance`, `point_hold` and `point_lot.remaining` allow UPDATE.

### [S9-14] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1446 to 1456, 1503, 1521 to 1532](../../specs/loyalty-system.md#L1446)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Add "Account provisioning", listing when each account type is created:

    | When | Accounts | Created by |
    |---|---|---|
    | Tenant creation | `issuer`, `expired`, `adjustment`, `migration` | `tenancy.service.createTenant` |
    | Partner enabled | `redeemed:{provider}` | `tenancy.service` |
    | Campaign approval | `campaign_budget:{campaign_id}` | campaigns |
    | Membership creation | `shop_points:{membership_id}` | identity |

    Each account is created in the same transaction as its trigger. Remove "per tenant" from 0009.

### [S9-15] [`implementation-readiness`] - Severity: Medium
*   **Affected Scope:** [Lines 1465 to 1471](../../specs/loyalty-system.md#L1465) (0005)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **`staged_line.status`** covers intake only: RECEIVED, VALID, INVALID, UNMAPPED, UNMAPPED_EXPIRED, CONFLICT, WAITING_FOR_ORIGINAL (returns), DROPPED.
    *   **New table:** `line_campaign_outcome (tenant_id, line_id, campaign_id, outcome, points, txn_id)`, with outcome one of POSTED, OVER_BUDGET, DECLINED, NOT_ELIGIBLE_OVERLAP, NOT_ELIGIBLE_RULE.
    *   **Transitions:** add a transition list.

### [S9-16] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1595 to 1608, 1721 to 1731](../../specs/loyalty-system.md#L1595)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Campaign state transitions:** add a table, including:
        *   BUDGET_EXHAUSTED goes back to ACTIVE when the cap is raised or budget is returned;
        *   PAUSED can be reached from ACTIVE or BUDGET_EXHAUSTED;
        *   ENDED is set at end date plus the grace period;
        *   CLOSED follows ENDED once the last return window passes.
    *   **Cron table in Asia/Ho_Chi_Minh, each job with its key:**

        | Time | Job |
        |---|---|
        | 00:05 | campaign start and end |
        | 02:00 | file cutoff, then intake |
        | 05:00 | reconciliation |
        | 1st of the month, 01:00 | expiry, plus partition creation for next month |
        | First day of the quarter, 01:30 | tier recalculation |
        | Daily, 03:00 | unmapped expiry |
        | Daily, 06:00 | negative-balance case check |
        | Daily, 06:30 | migration parallel run |
        | Hourly | partner balance alert |

### [S9-17] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1415, 1429, 1479, 1534](../../specs/loyalty-system.md#L1429)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Phone numbers:** normalised to E.164, then encrypted in the app with AES-256-GCM. A data key is wrapped by the cloud KMS (OQ 8 decides which).
    *   **Matching:** a blind index column, `phone_hmac`, holds HMAC-SHA256 under a separate key. Matching and rate limits use `phone_hmac`.
    *   **Key rotation:** a new key version is stored alongside each value, and rows are re-encrypted in the background.
    *   **Voucher codes:** same scheme, without an index.

### [S9-18] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1418 to 1423, 1527 to 1532, 1630 to 1645, 1673, 1733 to 1742](../../specs/loyalty-system.md#L1418)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Values that are business policy are added to open question 11 as defaults for the owner to confirm. They are not presented as decided.
*   ***Proposed Edit:***
    *   **Ledger:** list one service method per transaction type.
    *   **Events:** list the names and payloads (LedgerPosted, BudgetThresholdReached, RedemptionIssued, RedemptionPending, RedemptionFailed, FileProcessed, ReconciliationFailed).
    *   **Event helper:** `publish(trx, name, payload)` calls `boss.send(name, payload, { db: kyselyAdapter(trx) })`. All queues are created at worker start.
    *   **Default values:**

        | Setting | Default |
        |---|---|
        | PENDING backoff | 1, 5, 15, 30 and 60 minutes, then hourly to 24 h |
        | Daily redemption limit | 3 per membership |
        | One-time code | 6 digits, valid 5 minutes, 3 per phone per 15 minutes, 10 per device per day |
        | GPS accuracy | 30 m or better |
        | Report statement timeout | 30 s |
        | Queue alerts | depth above 10,000 for 15 minutes, or more than 50 failed jobs per hour |

### [S9-19] [`implementation-readiness`] - Severity: Medium
*   **Affected Scope:** [Lines 1647 to 1660, 1964 to 1971](../../specs/loyalty-system.md#L1647)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** These go in `api.md`.
    *   **Day pack:** `GET /v1/field/day-pack?date=` returns the route, shops, balances, targets and SKUs, with an `as_of` time.
    *   **Sync:** `POST /v1/field/sync` takes a batch of up to 100 records. Each record has a `client_id`, a UUIDv7 made on the phone.
    *   **Sync results:** one per record: ACCEPTED, DUPLICATE (returns the original server ID), or REJECTED with a code.
    *   **Photos:** a presigned S3 PUT, max 2 MB, JPEG.

### [S9-20] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1339 to 1347](../../specs/loyalty-system.md#L1339)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Replace "four places" with the full list, citing each PLANNING.md line:
    *   18, 43 and 55: BullMQ;
    *   19 and 153: Redlock;
    *   46 and 52: Redis as the event bus;
    *   20, 21, 228, 229, 235 and 253: Kubernetes and 5,000 RPS;
    *   158: negative balance auto-offset;
    *   170: 5-second auto-refund;
    *   81: "Pause" at 100%;
    *   128 to 133: the 5-step rule order;
    *   136 to 149: the single-table ledger;
    *   plus the four already listed.

### [S9-21] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1317 to 1327](../../specs/loyalty-system.md#L1317) (build order)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Steps as a table:** each step lists its migrations, modules, the test suites that must pass, and a demo checkpoint.
    *   **Step 1 gains:** `approval` and `audit_record`, which move to 0002.
    *   **Step 4 gains:** notifications.
    *   **Step 5 gains:** reporting and reconciliation.
    *   **Step 10:** tenant migration.
    *   **Steps 3 to 6:** campaigns are created through the API with a seed script until step 7.
    *   **SFA:** marked as a parallel track whose migration (0007) can be applied in any order after 0002.

### [S9-22] [`implementation-readiness`] - Severity: Medium
*   **Affected Scope:** [Lines 1997 to 2047](../../specs/loyalty-system.md#L1997)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **API repo target files:** `.github/workflows/ci.yml` in each repo, plus these package.json scripts:
        *   `test:isolation`, `test:ledger`;
        *   `lint:migrations` (squawk);
        *   `contract:check` (oasdiff against the last tag, run in `loyalty-api`).
    *   **Both Flutter test plans:** one golden test per drawn screen and state, plus a token contrast unit test.
    *   **iOS builds:** run on a macOS runner.
    *   **Staging:** stated as a prerequisite tied to OQ 8.

### [S9-23] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1789 to 1834, 1899 to 1906, 1944 to 1950, 1988 to 1995](../../specs/loyalty-system.md#L1789)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **Name test files** for the missing cases:
        *   `expiry.spec.ts`;
        *   `tier.spec.ts`;
        *   `grace.spec.ts` (day 7 accepted, day 8 rejected);
        *   `stacking.spec.ts`;
        *   `split.spec.ts` (third brand discarded and not stored);
        *   `pin.spec.ts`;
        *   `gift-order.spec.ts`;
        *   `field-sync.spec.ts`;
        *   `maker-checker.spec.ts`.
    *   **App-side tests:** the negative-balance block, PIN lockout and rep activation.
    *   **Fixtures:** the section 6 worked examples become fixtures with their stated numbers.

### [S9-24] [`implementation-readiness`, `codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1610 to 1644](../../specs/loyalty-system.md#L1610)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** The real formats come from real distributors. They cannot be invented, so the fix gates the adapters rather than describing them.
*   ***Proposed Edit:***
    *   **Pilot scope:** canonical CSV and the batch API only.
    *   **Deferred adapters:** SAP, Lac Viet, Fast and the benefits adapters move behind a new open question 12: "Collect one sample export and field map per ERP from the design-partner distributors."

### [S9-25] [`codebase-details`] - Severity: Medium
*   **Affected Scope:** [Lines 1905, 2035](../../specs/loyalty-system.md#L1905)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** "in light and dark" becomes "in the light theme. A dark theme is out of scope for the first release, matching the exported `DESIGN.md` files."

### [S9-26] [`codebase-details`, `style`, `implementation-readiness`] - Severity: Medium
*   **Affected Scope:** [Lines 1333 to 1337](../../specs/loyalty-system.md#L1333)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Delete the entry. Add to `.paul/` a note to commit the folder before the build starts, because it is untracked today.

### [S9-27] [`codebase-details`, `implementation-readiness`] - Severity: Medium
*   **Affected Scope:** [Lines 1635, 1645, 1697](../../specs/loyalty-system.md#L1635)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Redemption owns `partner-reconciliation.job.ts`, which matches statements. The Reporting "Partners" check reads the job's latest result and does not match again.

### [S9-28] [`style`] - Severity: Medium
*   **Affected Scope:** [Lines 2033 to 2047](../../specs/loyalty-system.md#L2033)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   **p95:** "p95 under 200 ms on staging for `GET /v1/me/memberships`, `/v1/balance` and `/v1/history` at 2,000 requests per second for 10 minutes".
    *   **UI gate:**
        *   "WCAG 2.2 AA (4.5:1 text, 3:1 non-text) in default, hover and focus, measured by `verify_states.mjs`";
        *   "no horizontal overflow from 280 px, `verify_responsive.mjs`".
    *   **Migration gate:** "totals per account match the brand's last closing statement exactly", and "the agreed period (default 4 weeks, set by the brand's Finance owner)".
    *   **Redemptions:** "at least 99% of e-voucher redemptions in the last 14 pilot days end ISSUED within 24 h (a PENDING that resolves to ISSUED counts)".
    *   **Penetration test:** "all High and Critical penetration-test findings are fixed and retested".
    *   **Owner sign-off:** these exit values belong to the pilot gate decision (ZO-1), which is still open.

### [S9-29] [`style`] - Severity: Medium
*   **Affected Scope:** [Line 1605](../../specs/loyalty-system.md#L1605)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** "When budget used reaches 80%, alert the campaign's Trade Marketing Checker. At 100%, the campaign moves to BUDGET_EXHAUSTED, further lines go to `over_budget_line`, and Finance is copied (section 7)."

### [S9-30] [`style`] - Severity: Medium
*   **Affected Scope:** [Line 1659](../../specs/loyalty-system.md#L1659)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:*** Keep the Vietnamese copy and add: "(250,000 VND more in sales earns 1,000 more points; the app uses the Vietnamese period as the thousands separator)".

### [S9-31] [`codebase-details`] - Severity: Low
*   **Affected Scope:** [Lines 1399 to 1401](../../specs/loyalty-system.md#L1399)
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Small, but it would fail at runtime as written.
*   ***Proposed Edit:*** "runs `SELECT set_config('app.tenant_id', $1, true)`".

### [S9-32] [`style`] - Severity: Low
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Proposed Edit:***
    *   Link the sheet names to section 14.
    *   List the eight states.
    *   Remove "small" and "on purpose".

### [S9-33 to S9-37] [`style`, `implementation-readiness`, `codebase-details`] - Severity: Low
*   ***AI Suggestion:*** DECLINE
*   ***Justification:*** These are recorded and not fixed:
    *   passive voice and labels;
    *   the gate labels;
    *   unit spacing;
    *   the EGM footer, which the skill adds;
    *   ADR file names;
    *   module file naming;
    *   `consent_record` tenancy, which is covered by the S9-13 platform table list;
    *   the font, which is already fixed in every `DESIGN.md`;
    *   IaC, which is pending OQ 8;
    *   the npm registry;
    *   the OTel exporter.

    The S9-22 and S9-09 fixes cover the macOS runner and the font loader.
