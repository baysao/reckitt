# Stage 9: Implementation Readiness Report

**Target:** `.paul/design/specs/loyalty-system.md`, lines 1293 to 2053
(`## Detailed Implementation Plan` to the end of the file).

**Standard:** `implementation-readiness-standard.md` (the Zero-Decision Rule:
an implementer must not have to choose an API path, a schema, a dependency
or a design).

**Context the reviewers read:**

*   `.paul/PLANNING.md`;
*   `.paul/design/opendesign/` (31 screens, three `DESIGN.md`, `tokens.json`,
    `tailwind.config.js` and `assets/theme.css`);
*   lines 1 to 1292 of the spec, read as context only.

`prd.md` was excluded.

## Reviewer status

| Reviewer | Status | Blocker | Major | Nit |
|---|---|---|---|---|
| egm-implementation-readiness | completed | 5 | 19 | 5 |
| egm-codebase-details | completed | 5 | 20 | 10 |
| egm-style | completed | 0 | 7 | 11 |

Verdict from both technical reviewers: the plan **fails** the Zero-Decision
Rule. It has a usable module and file layout. It leaves these open:

*   the API surface;
*   column-level schema;
*   the cross-tenant intake model;
*   internal contracts;
*   dependency choices;
*   the token merge.

## Consolidated findings

Findings raised by more than one reviewer are merged. The source IDs are:

*   `IR-n`: implementation readiness;
*   `CD-n`: codebase details;
*   `ST-n`: style.

### Blockers

| ID | Finding | Lines | Sources |
|---|---|---|---|
| S9-01 | Only 2 endpoints are defined; there is no endpoint table, version prefix, error envelope or pagination rule | 1299, 1310, 1542, 1744 to 1753 | IR-1, CD-1 |
| S9-02 | Migrations list table names only: no columns, keys, indexes or enums. There is no points-lot table (oldest-first expiry, returns against lots), no tier-history table and no earned-so-far source for cap windows | 1425 to 1503 | IR-2, IR-3, CD-2 |
| S9-03 | Earn job: Campaigns says one job per campaign, while Integration Hub owns `earn.job.ts` and keys jobs per membership. The two cannot both hold. There is no per-tenant concurrency mechanism in pg-boss | 1606 to 1607, 1614, 1624 to 1625 | IR-4, CD-5 |
| S9-04 | Rule engine input, output and explanation types are undefined, and so is the rounding remainder rule | 1576 to 1586 | IR-5 |
| S9-05 | Cross-tenant intake: `distributor`, `distributor_customer_map` and `sku` are tenant tables under FORCE RLS, yet files arrive before the tenant split. Pre-split rows cannot be inserted, and multi-brand portal uploads have no owner | 1437 to 1444, 1469 to 1471, 1620 to 1622, 1879 to 1887 | CD-3, IR-18 |
| S9-06 | The tenant accent is checked only at 3:1 on white. Every `DESIGN.md` also requires 4.5:1 for white text on the accent (the primary button label) | 1530, 1906, 2038 | CD-4, IR-9 |

### Majors

| ID | Finding | Lines | Sources |
|---|---|---|---|
| S9-07 | Token merge is not specified. `color.primary` is the accent in the apps but ink `#141414` in the admin. CSS names differ beyond the prefix (`--dur-*` against `--duration-*`, `--text-heading` against `--text-headline`). Also missing: the tint and hover derivation from a tenant hex, and where the accent reaches the client | 1300, 1844 to 1852, 1940 to 1942 | IR-8, CD-6, CD-9 |
| S9-08 | Token distribution contradicts itself: a private npm package is listed as a Flutter git dependency | 1300, 1852, 1915, 1959 | IR-8, CD-7 |
| S9-09 | Dependencies are unchosen or unpinned in all four repos: migration runner, test runner, Redis, S3, SFTP, auth, SMS and push SDKs, the OpenAPI generators, Flutter state and routing, and admin styling. NestJS 10 is a prior major. The Dart client is said to be published by the API and also generated in each app | 1299, 1311, 1353 to 1365, 1838 to 1842, 1910 to 1917, 1954 to 1962 | IR-7, CD-8, CD-12, CD-26 |
| S9-10 | Screens and plan items do not map. Shop 09, 10 and 13 and rep 06 have no feature folder. Admin 04, 06, 07 and 12 do not map to routes. These items have no screen: admin `shops`, `field` and `migration`, the platform console, rep auth, gift delivery and POSM photos | 1860 to 1887, 1919 to 1936, 1973 to 1986 | IR-10, IR-12, IR-13, CD-11 |
| S9-11 | Auth gaps: redemption PIN (storage, reset, lockout), staff second factor type, token format and refresh, brand-switch token exchange, biometric re-login credential, and whether reps are staff users | 1406 to 1416 | IR-11, CD-16 |
| S9-12 | The notification inbox (shop 09) has no table or endpoint, only a delivery log | 1662 to 1673 | IR-11 |
| S9-13 | Roles and RLS: `schema_owner` is used but never created. How `platform_ops` is reached (SET ROLE or a separate pool, BYPASSRLS or not) is unstated. The RLS recipe is stated only for 0002. `account_balance` and `point_hold` need UPDATE | 1371, 1402 to 1404, 1431 to 1456 | IR-14, CD-14, CD-28 |
| S9-14 | Account provisioning: no method or trigger creates `issuer`, `expired`, `adjustment`, `redeemed`, `migration`, `campaign_budget` and `shop_points` accounts | 1446 to 1456, 1503, 1521 to 1532 | IR-15, CD-29 |
| S9-15 | The `staged_line` status set cannot express returns waiting for their invoice, expired unmapped lines, over-budget or declined lines, or overlap ineligibility. One line can have different outcomes per campaign | 1465 to 1471, 1588 to 1628 | IR-16 |
| S9-16 | The campaign state transition table is missing. The scheduler list has no times or zone, and is missing the tier recalculation, unmapped expiry, negative-balance case, partition creation, migration parallel run, campaign start and end, and the low partner balance alert | 1595 to 1608, 1721 to 1731 | IR-17, CD-18, CD-19 |
| S9-17 | Encrypted phone numbers cannot be matched: no blind index, normalisation (E.164), algorithm or key source. Voucher codes have the same gap | 1415, 1429 to 1430, 1479, 1534 to 1544 | IR-19, CD-15 |
| S9-18 | These internal contracts and constants are missing: ledger method signatures, event names and payloads, the pg-boss send-inside-a-Kysely-transaction adapter, the PENDING backoff schedule, the daily redemption limit, OTP length, expiry and rate limits, GPS accuracy, timeouts and alert thresholds | 1418 to 1423, 1527 to 1532, 1630 to 1645, 1673, 1733 to 1742 | IR-20, IR-27, CD-13, CD-17 |
| S9-19 | Field-sales offline sync is underspecified: the day pack format, sync protocol, client ID format, duplicate response, and photo size and path | 1647 to 1660, 1964 to 1971 | IR-21 |
| S9-20 | The PLANNING.md correction list names 4 conflicts. Both reviewers found others: BullMQ, Redlock, Redis as the event bus, 5,000 RPS on Kubernetes, the 5-second auto-refund, negative-balance auto-offset, "Pause" at 100%, the single-table ledger and the 5-step rule order | 1339 to 1347 | IR-22, CD-23 |
| S9-21 | Build order gives no files, migrations, tests or demo per step. Step 1 needs the approval and audit tables, which come in 0004 and 0008. Migration, notifications and reporting have no step | 1317 to 1327 | IR-6, CD-20 |
| S9-22 | Verification relies on artefacts the plan never creates: CI files, the contract job, migration lint, `test:isolation` and `test:ledger` scripts, coverage config, staging, and Flutter golden tests (section 14a) | 1997 to 2047 | IR-23, CD-34 |
| S9-23 | Test cases are missing for these decided rules: expiry order, tier moves, the grace boundary, stacking, the third brand being discarded, the negative-balance block, PIN lockout, gift cancel, rep activation and field-sales server rules. The section 6 worked examples are not fixtures | 1789 to 1834, 1899 to 1906, 1944 to 1950, 1988 to 1995 | IR-24, CD-21 |
| S9-24 | The SAP, Lac Viet, Fast and benefits adapters have no input format, sample or mapping, and no open question gates them | 1610 to 1616, 1632 to 1644 | IR-18, CD-22 |
| S9-25 | Admin tests require a dark theme that no artifact designs | 1905, 2035 | CD-10 |
| S9-26 | The self-referential spec entry says "stays in git history", but `.paul/` is untracked | 1333 to 1337 | CD-24, ST-1, IR-25 |
| S9-27 | Partner statement matching is owned by both Redemption and Reporting | 1635, 1645, 1697 | CD-25, IR-26 |
| S9-28 | Verification and exit criteria are not checkable: p95 200ms has no endpoints, load or environment; "contrast and states pass" has no criterion or tool; "brand's figures" and "agreed period" are undefined; "99% succeed" has no window; "pen test findings closed" has no severity bound | 2033 to 2047 | ST-3, ST-4, ST-5, ST-6 |
| S9-29 | "Thresholds at 80% and 100%" has no subject or action | 1605 | ST-7 |
| S9-30 | The Vietnamese example string has no English gloss and uses a period as the thousands separator, unlike the rest of the plan | 1659 | ST-2 |

### Nits

| ID | Finding | Sources |
|---|---|---|
| S9-31 | `SET LOCAL` takes no bind parameter; use `set_config('app.tenant_id', $1, true)` | CD-27 |
| S9-32 | Sheet names have no path; "all eight states" is not listed; "small helper", "kept small and duplicated on purpose" | ST-8, ST-9, ST-10, ST-11 |
| S9-33 | Passive "detected and marked"; "Fix mapping requests"; "coin count-up" label | ST-12, ST-13, ST-14 |
| S9-34 | Only two gates are labelled blocking; label punctuation, `&`, and unit spacing are inconsistent; EGM is not expanded | ST-15 to ST-18 |
| S9-35 | No ADR file names; `integration.module.ts` naming; `consent_record` tenancy | IR-29, CD-30, CD-31 |
| S9-36 | The font is not named in the plan (Be Vietnam Pro is in every DESIGN.md), and Flutter bundling is unstated | IR-28, CD-32 |
| S9-37 | No IaC tool (pending OQ 8); `flutter build ipa` needs a macOS runner; no npm registry named; no OTel exporter | CD-33, CD-34, CD-35, IR-27 |

## Verified as consistent (codebase details)

*   **Screen files and counts:** shop 13, rep 6, admin 12.
*   **Sheet names:** match the `DESIGN.md` names.
*   **Tooling:** `@google/design.md` 0.4.0 matches the config headers.
*   **Token prefixes:** match `theme.css`.
*   **Values:** the 400ms count-up, the 50 m rule and the 60-day version
    retention agree with the spec and the screens.
*   **Admin HTML:** contains no native select.
