---
phase: 01-tenancy-identity
plan: 03
subsystem: api
tags: [nestjs, tenancy, identity, maker-checker, contrast-gate, oklch, otp, jwt, rls, audit]

# Dependency graph
requires:
  - phase: 01-tenancy-identity plan 01-02
    provides: the common kernel (withTenantTransaction, platformOps, uuidv7), auth machinery, migration 0001, column crypto
provides:
  - migration 0002_tenancy_and_master_data.sql: 12 tenant tables under FORCE RLS with the append-only audit trigger, 3 platform tables, maker-checker approval table with the self-approval CHECK
  - tenancy module: tenant creation (platformOps + audited), settings with the three-pair contrast gate, branding check endpoint, user management, platform console
  - identity module: the api.md section 2 surface (OTP login, refresh rotation, staff login with TOTP, memberships, brand switch, PIN, linking with consent, rep activation), maker-checker guard
  - shared api-boundary: bearer guard, roles guard, platform-operator guard, error envelope filter
affects: [01-04 (isolation suites exercise these endpoints), phase 2 (ledger provisioning seam), phase 3 (campaign approvals reuse the approval machine)]

# Tech tracking
tech-stack:
  added: []
  patterns: [approval state machine as pure functions with DB shells, contrast gate as pure luminance math, @Inject tokens for interface-typed dependencies, guards with @Optional config params]

key-files:
  created: [loyalty-api/src/modules/tenancy/tenancy.module.ts, loyalty-api/src/modules/tenancy/tenancy.service.ts, loyalty-api/src/modules/tenancy/tenant-settings.service.ts, loyalty-api/src/modules/tenancy/tenant-settings.controller.ts, loyalty-api/src/modules/identity/identity.module.ts, loyalty-api/src/modules/identity/shop-identity.service.ts, loyalty-api/src/modules/identity/linking.service.ts, loyalty-api/src/modules/identity/staff.service.ts, loyalty-api/src/modules/identity/roles.ts, loyalty-api/src/modules/identity/auth.controller.ts, loyalty-api/src/modules/identity/staff.controller.ts, loyalty-api/src/modules/shared/api-boundary.ts, loyalty-api/migrations/0002_tenancy_and_master_data.sql]
  modified: [loyalty-api/src/common/common.module.ts, loyalty-api/src/common/tenancy/tenant-context.ts, loyalty-api/src/run-modes.ts]

key-decisions:
  - "Ledger account provisioning is a documented no-op stub in createTenant (phase 2, migration 0003)"
  - "User role approvals store subject_type TENANT_SETTINGS with kind USER in the PROPOSE audit row (approval CHECK list is frozen)"
  - "session/switch rotates the refresh onto the chosen membership; a pre-switch refresh is REFRESH_INVALID by design"

patterns-established:
  - "every platform console call runs through platformOps(...) and is audited"
  - "settings changes are maker-proposed, checker-approved; self-approval refused in code AND by the database CHECK"
  - "interface-typed constructor dependencies get @Inject tokens; guards with config params take @Optional"

# Metrics
duration: 74min
started: 2026-11-14T15:11:00+07:00
completed: 2026-11-14T16:25:00+07:00
description: "Tenancy and identity modules over migration 0002: tenant creation, contrast-gated settings, maker-checker approvals, and the full api.md section 2 identity surface, 107 tests and a DI-clean boot"
type: Summary
about: "loyalty-system"
---

# Phase 1 Plan 03: Tenancy and Identity Modules Summary

**The two core modules over migration 0002: brand tenants created through an audited platform console, settings gated by the three-pair contrast check with maker-checker approvals, and the complete api.md section 2 identity surface (OTP login, refresh rotation, brand switch, linking with consent, rep activation) - 107 tests green and a DI-clean boot.**

## Performance

| Metric | Value |
|--------|-------|
| Duration | 74 minutes (delegate 58 + qualification and DI fix 16) |
| Started | 2026-11-14T15:11:00+07:00 |
| Completed | 2026-11-14T16:25:00+07:00 |
| Tasks | 3 completed (migration landed separately in 72dd694) |
| Files modified | 17 |

## Acceptance Criteria Results

| Criterion | Status | Notes |
|-----------|--------|-------|
| AC-1: Migration 0002 applies with RLS and append-only audit | Pass | 22 tables total on the live database; every tenant table FORCE RLS with the tenant policy; UPDATE on audit_record refused by the trigger (verified with a real insert-then-update attempt); lint green |
| AC-2: Tenant creation through the platform console is gated and audited | Pass | unit tests: duplicate code CODE_EXISTS, accent #F2A7C3 fails ACCENT_CONTRAST_FAILED with the failing pair, #b8336a passes; every call audited; non-operator refused; boot-verified wiring |
| AC-3: Settings change through maker-checker with the contrast gate | Pass | unit tests: PUT returns an approval_id and lands nothing until a different checker approves; self-approval refused; branding check returns three pairs with ratios, minimums and the derived ladder (OKLCH verified against tokens-map.md's measured table) |
| AC-4: Identity and session behave per contract | Pass | unit tests: OTP limits, memberships listing for a two-brand shop, switch scoping with MEMBERSHIP_NOT_FOUND, CONSENT_REQUIRED without consent, OTP_INVALID on wrong code, PIN format enforcement; DB-backed e2e evidence lands in 01-04's isolation suites |

## Accomplishments

- The maker-checker machine is pure functions with database shells: submit, approve (checker role enforced against staff_role), reject with mandatory reason, self-approval refused before any write and again by the approval table CHECK.
- The contrast gate is real luminance math, verified against the tokens-map measured table before the service was written; the settings flow refuses any accent failing any pair.
- Every platform console route runs through platformOps(...) with its audit row in the same transaction.

## Task Commits

| Task | Commit | Type | Description |
|------|--------|------|-------------|
| Task 1: Migration 0002 | `72dd694` | feat | 12 tenant tables + 3 platform tables, RLS, append-only trigger, grants |
| Task 2 + 3: Modules | next commit | feat | tenancy and identity modules, api-boundary, DI fixes, unit tests |

Plan facts and lint tooling: `01b923f` lineage, `52c99a9` lineage.

## Files Created/Modified

| File | Change | Purpose |
|------|--------|---------|
| `loyalty-api/migrations/0002_tenancy_and_master_data.sql` | Created | The plan 01-03 schema |
| `loyalty-api/src/modules/tenancy/` (4 files) | Created | Tenant creation, settings, branding check, users, platform console |
| `loyalty-api/src/modules/identity/` (7 files) | Created | Auth endpoints, shop identity, linking, staff, roles |
| `loyalty-api/src/modules/shared/api-boundary.ts` | Created | Bearer/roles/platform-operator guards, error envelope filter |
| `loyalty-api/test/modules/` (5 specs) | Created | 46 new unit tests |
| `loyalty-api/src/run-modes.ts` | Modified | api row gains TenancyModule and IdentityModule |
| `loyalty-api/src/common/common.module.ts`, `src/common/tenancy/tenant-context.ts` | Modified | APP_DB provider, tenantAuditStatement/writeTenantAudit |

## Decisions Made

| Decision | Rationale | Impact |
|----------|-----------|--------|
| Ledger provisioning stub in createTenant | ledger_account is migration 0003 (phase 2); a fake insert would be worse than a named seam | Phase 2 fills the stub; the endpoint contract stays stable |
| User role approvals as TENANT_SETTINGS + kind USER audit row | The approval table's frozen subject_type CHECK has no user kind; a migration edit would break applied databases | Phase 3+ can add the CHECK value via a new migration if needed |
| link/confirm carries the phone in the body | The applied otp_challenge has no ciphertext column, so the new shop_identity row cannot be created without it | api.md contract deviation, logged to DEBT-010 for the next review |
| session/switch adds refresh_token to the response | The frozen refresh_token schema has no tenant column; the switch rotates onto the chosen membership | api.md contract deviation, logged to DEBT-010 |

## Deviations from Plan

### Summary

| Type | Count | Impact |
|------|-------|--------|
| Auto-fixed | 8 | Two are correctness fixes found at boot; the rest are frozen-schema adaptations |
| Scope additions | 2 | api-boundary.ts and staff.controller.ts (one owner for guards and the error envelope) |
| Deferred | 1 | DEBT-010 contract reconciliation |

**Total impact:** essential fixes; the two contract-shape deviations are documented and carry a reconciliation row.

### Auto-fixed Issues

**1. Correctness [DI wiring: interface-typed dependencies without @Inject]**
- **Found during:** qualification boot check (the delegate never boots)
- **Issue:** ShopIdentityService's 5th constructor param was an interface (`ShopIdentityServiceDependencies`) with no token; Nest refused the dependency at boot
- **Fix:** SHOP_IDENTITY_DEPS token + a module provider building limiter, refresh store and directory; PlatformOperatorGuard's array param made @Optional() (bare class usage applies the default)
- **Files:** shop-identity.service.ts, identity.module.ts, api-boundary.ts
- **Verification:** RUN_MODE=api boots with zero resolve errors and /v1/health 200
- **Commit:** next commit

**2. Correctness [lint regex missed CREATE TABLE IF NOT EXISTS]**
- **Found during:** task 1 qualify
- **Issue:** the classifier found 0 tables after the hygiene fix
- **Fix:** regex accepts optional IF NOT EXISTS; classification merged into one pass
- **Files:** scripts/check-migrations.mjs
- **Verification:** 22 tables classified across both migrations
- **Commit:** 72dd694

**3-7. Frozen-schema adaptations** (delegated, each with a documented reason): settings omits grace_days/stacking until phase 3 columns exist; price tolerance validates as nonnegative VND against price_tolerance_vnd; rep activation is service logic with unit tests (the /v1/field routes belong to phase 9); brand B hover/active hexes differ by gamut-fit precision at the sRGB edge (gate-relevant pairs match exactly); settings payloads live in their PROPOSE audit rows.

### Deferred Items

| Debt row | What is deferred | Trigger | Check |
|----------|------------------|---------|-------|
| DEBT-010 | Reconcile the two api.md contract deviations from 01-03 (link/confirm phone field; session/switch refresh_token) at the next api.md review | phase:01 | text_present on api.md for the documented shapes |

## Issues Encountered

| Issue | Resolution |
|-------|------------|
| The SWC build experiment (tooling chore) broke Nest DI at boot | Reverted to the tsc builder; decision D-002 records the measured numbers and the cause. The boot check that caught it is now a standing qualification step |
| The delegate's verify chain never boots the app, so a DI break survived 107 green tests | Fixed in-thread; the boot check is now part of qualification (LEARNINGS L-005) |

## Reflect and RSI

reflect: cstack-reflect run at apply. Findings: L-005 (validated - compile-green does not imply DI-green; boot-smoke.mjs created and mutation-proven) filed to LEARNINGS.md; the two DI wiring fixes are recorded in Auto-fixed Issues.
rsi: no separate experiment - the mechanical fix (boot-smoke.mjs) is the structure that enforces the lesson (encode-lessons-in-structure); its mutation probe is the verification.

## Next Phase Readiness

**Ready:**
- Tenancy and identity endpoints for the isolation suites (01-04)
- The approval machine reusable by campaigns (phase 3) and the reward catalogue
- The tenant audit interceptor's target surface

**Concerns:**
- Two api.md contract deviations await reconciliation (DEBT-010)
- The OTP delivery adapter (SMS/ZNS) and device persistence are named seams, not implementations

**Blockers:** None

---
*Built with PAUL Framework v1.4*
*Phase: 01-tenancy-identity, Plan: 03*
*Completed: 2026-11-14*
