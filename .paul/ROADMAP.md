---
description: "Loyalty System - milestone and phase structure"
type: Roadmap
about: "loyalty-system"
---

# Roadmap: Loyalty System

## Overview

From zero repositories to a pilot-ready platform in 10 phases that mirror
the spec's build order (`.paul/PLANNING.md` Phases, spec Detailed
Implementation Plan "Build order"). The backend core comes first (tenancy
and identity, then the ledger, then the rule engine and campaigns), then the
nightly intake and redemption machinery, then the three frontends against
the 31 drawn screens, then field sales (parallel) and tenant migration. A
phase ends when its suites pass and its demo runs. Until phase 7, campaigns,
settings and approvals are created through the API with `scripts/seed.ts`.

## Current Milestone

**v0.1 Initial Release** (v0.1.0)
Status: In progress
Phases: 2 of 10 complete

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with [INSERTED])

Phases execute in numeric order; phase 9 may start after phase 3 and run in
parallel with phases 4 to 8.

| Phase | Name | Plans | Status | Completed |
|-------|------|-------|--------|-----------|
| 1 | Tenancy, identity, master data, approvals, audit | 4 | Complete | 2026-11-14 |
| 2 | Ledger | 3 | Complete | 2026-11-14 |
| 3 | Rule engine and campaigns | TBD | Not started | - |
| 4 | Nightly intake, returns, notifications | TBD | Not started | - |
| 5 | E-voucher redemption and reconciliation | TBD | Not started | - |
| 6 | Shop app | TBD | Not started | - |
| 7 | Admin screens and distributor portal | TBD | Not started | - |
| 8 | Physical gifts and other benefits | TBD | Not started | - |
| 9 | SFA and rep app (parallel track) | TBD | Not started | - |
| 10 | Tenant migration | TBD | Not started | - |

## Phase Details

### Phase 1: Tenancy, identity, master data, approvals, audit

**Goal:** Two tenants created; one shop linked to both; tenant A cannot read
tenant B's data.
**Depends on:** Nothing (first phase)
**Research:** Unlikely (zero-decision spec; step 1 confirms each pinned
major against the current release and records it in the lockfiles)

**Scope:**
- Migrations 0001 and 0002
- Modules: tenancy, identity, master-data, audit, `common/*`
- Must pass: isolation tests (tenancy and identity endpoints); a test that
  a maker cannot approve their own change

**Plans:**
- [x] 01-01: loyalty-api scaffold and local docker environment
- [x] 01-02: Migration 0001 and the common kernel (tenancy context, events, crypto, auth machinery)
- [x] 01-03: Migration 0002, tenancy module, identity module
- [x] 01-04: Master data, audit, seed, phase 1 suites, demo (checkpoint)

### Phase 2: Ledger

**Goal:** An EARN, REDEEM and EXPIRE sequence; rebuilt balances match the
stored ones.
**Depends on:** Phase 1 (accounts, tenants and RLS context)
**Research:** Unlikely (D3 and the ledger rules are fixed in the spec)

**Scope:**
- Migration 0003
- Module: ledger
- Must pass: `test:ledger` (invariants, idempotency, lots)

**Plans:**
- [x] 02-01: Migration 0003 + account provisioning integration
- [x] 02-02: Ledger module core (eleven methods, lots engine, holds)
- [x] 02-03: test:ledger suite, suite hygiene, step 2 demo

### Phase 3: Rule engine and campaigns

**Goal:** A seeded campaign simulated over a sample period.
**Depends on:** Phase 2 (ledger postings)
**Research:** Unlikely

**Scope:**
- Migration 0004
- Modules: rule-engine, campaigns
- Must pass: rule engine, budget, stacking, grace period and tier tests
- Gate: DEBT-002 (Open Question 11 defaults, currently proposals) must be
  confirmed before this phase starts

**Plans:**
- Defined during /paul:plan

### Phase 4: Nightly intake, returns, notifications

**Goal:** A CSV covering three brands posts points; a push notification and
an inbox item arrive.
**Depends on:** Phase 3 (campaign jobs)
**Research:** Likely (ERP input formats pending DEBT-003 sample exports,
Open Question 12)

**Scope:**
- Migrations 0005 and part of 0008 (notification and inbox tables)
- Modules: integration-hub, campaigns jobs, notifications
- Must pass: file split, returns, inbox and one-time-code limit tests

**Plans:**
- Defined during /paul:plan

### Phase 5: E-voucher redemption and reconciliation

**Goal:** A redemption against the fake partner, including PENDING; a clean
05:00 report.
**Depends on:** Phase 4 (notification and inbox tables)
**Research:** Unlikely (partner contracts fixed in the spec; Open Question
10 asks whether UrBox and Got It can look up a redemption by the client's
reference)

**Scope:**
- Migrations 0006 and the rest of 0008 (support and reconciliation tables)
- Modules: redemption, reporting, support
- Must pass: redemption, PIN and reconciliation tests

**Plans:**
- Defined during /paul:plan

### Phase 6: Shop app

**Goal:** All 13 drawn screens running on a device.
**Depends on:** Phase 5 (endpoints the app calls)
**Research:** Unlikely (13 OpenDesign screens with DESIGN.md and tokens
exist)

**Scope:**
- `loyalty-shop-app`
- Must pass: widget and golden tests; CUJ 2 integration test
- Gate: DEBT-005 and DEBT-006 design batches should land before this phase

**Plans:**
- Defined during /paul:plan

### Phase 7: Admin screens and distributor portal

**Goal:** CUJ 4 end to end in the browser.
**Depends on:** Phase 6 (shared tokens package)
**Research:** Unlikely (12 OpenDesign screens exist)

**Scope:**
- `loyalty-admin`
- Must pass: Playwright, axe, contrast and responsive gates

**Plans:**
- Defined during /paul:plan

### Phase 8: Physical gifts and other benefits

**Goal:** A gift order through to delivery confirmation.
**Depends on:** Phase 7 (admin screens for fulfilment)
**Research:** Unlikely (tables already in 0006)

**Scope:**
- Redemption gift orders and benefits modules
- Must pass: gift order tests

**Plans:**
- Defined during /paul:plan

### Phase 9: SFA and rep app (parallel track)

**Goal:** An order made offline is synced exactly once.
**Depends on:** Phase 3 (may start after phase 3; migration 0007 applies
after 0002 and references no later table)
**Research:** Unlikely (day pack format, sync protocol and client ID format
were fixed in the Stage 9 round)

**Scope:**
- Migration 0007
- Modules: field-sales, `loyalty-rep-app`
- Must pass: field sync tests; CUJ 6 integration test
- Gate: DEBT-007 (ZO-5 brand-switcher decision) before this phase

**Plans:**
- Defined during /paul:plan

### Phase 10: Tenant migration

**Goal:** A sample old-system export: dry run, posted, compared.
**Depends on:** Phases 1 to 8
**Research:** Likely (old-system export samples not yet collected)

**Scope:**
- Migration 0009
- Module: migration
- Must pass: migration tests

**Plans:**
- Defined during /paul:plan

## Gates and Deferred Work

Tracked in `.paul/DEBT.toml`; checked with
`python ~/.agents/paul-framework/scripts/debt.py --run-checks`:

- DEBT-002 before phase 3: confirm the Open Question 11 defaults (owner).
- DEBT-003 before phase 4: ERP sample exports and field maps (owner).
- DEBT-005 and DEBT-006 before phases 6 and 7: OpenDesign batch for the
  routes marked "needs design", and visual blocker B1 (agent; the OpenDesign
  MCP must be reconnected with /mcp).
- DEBT-007 before phases 6 and 9: ZO-5 brand-switcher package decision
  (owner).
- DEBT-004 at the pilot milestone gate: decision and exit values, until
  then the pilot exit values in PROJECT.md are proposals (owner).

---
*Roadmap created: 2026-11-14*
*Last updated: 2026-11-14 after Phase 2*
