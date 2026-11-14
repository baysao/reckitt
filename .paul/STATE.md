---
description: "Loyalty System - current position and accumulated context"
type: ProjectState
about: "loyalty-system"
---

# Project State

## Project Reference

See: .paul/PROJECT.md (updated 2026-11-14)

**Core value:** The distributor invoice is the single source of points; each
line earns once, Finance reconciles to the last point, and a new brand is
configuration, not code.
**Current focus:** Re-initialized from the EGM-synced PLANNING.md - ready
for planning build step 1

## Current Position

Milestone: v0.1 Initial Release
Phase: 1 of 10 (Tenancy, identity, master data, approvals, audit) - Planning
Plan: 01-01 to 01-04 created, awaiting approval
Status: PLAN created, ready for APPLY
Last activity: 2026-11-14T11:57:07+07:00 - Created the four phase 1 plans

Progress:
- Milestone: [░░░░░░░░░░] 0%
- Phase 1: [░░░░░░░░░░] 0%

## Loop Position

Current loop state:
```
PLAN ──▶ APPLY ──▶ UNIFY
  ✓        ○        ○     [Plan created, awaiting approval]
```

## Accumulated Context

### Decisions

Owner decisions D1 to D6, recorded in PROJECT.md Key Decisions, PLANNING.md
and the spec:

- D1: one platform `shop_identity`, linked to a `shop_membership` per brand
- D2: one shared PostgreSQL 16 database with `tenant_id` and FORCE RLS,
  which fails closed
- D3: the ledger lives only in PostgreSQL, as double-entry postings
- D4: pg-boss queue; events are jobs created in the same transaction (no
  outbox, no BullMQ)
- D5: one shared shop app and one shared rep app, each with a brand switcher
- D6: four repositories (`loyalty-api`, `loyalty-admin`, `loyalty-shop-app`,
  `loyalty-rep-app`)

Also fixed: `.paul/PLANNING.md` is EGM-synced from the spec (do not edit by
hand; change the spec, then re-run the sync); where files differ, the spec
wins. The original V3 plan is archived at
`.paul/archive/PLANNING-v3-original.md`. Never read `.paul/prd.md`
(retired).

### Deferred Issues

7 rows in `.paul/DEBT.toml`, none overdue:

- DEBT-001: done (first commit `05847d4` holds `.paul/`).
- DEBT-002: confirm Open Question 11 defaults before phase 3 (owner).
- DEBT-003: ERP sample exports, Open Question 12 (owner).
- DEBT-004: pilot-gate decision and exit values; open, blocks the pilot
  milestone (owner).
- DEBT-005: OpenDesign batch for the "needs design" routes (agent; needs the
  OpenDesign MCP reconnected with /mcp).
- DEBT-006: visual blocker B1, spec section 14a (agent).
- DEBT-007: ZO-5 shared brand-switcher package or duplication (owner).

### Blockers/Concerns

None blocking planning. The spec's Open Questions 3 to 12 remain open (Q3
design partner, Q4 copy legality, Q5 business model, Q7 plan and team, Q8
hosting, Q9 legal, Q10 partner lookup, Q11 defaults, Q12 ERP formats); OQ11
gates phase 3 and OQ12 gates the format adapters (see ROADMAP.md Gates).

## Session Continuity

Last session: 2026-11-14
Stopped at: Phase 1 plans 01-01 to 01-04 created (vertical slices:
scaffold and environment; platform schema and kernel; tenancy and identity;
master data, audit, seed, suites and demo)
Next action: Review and approve the plans, then run
/paul:apply .paul/phases/01-tenancy-identity/01-01-PLAN.md
Resume file: .paul/phases/01-tenancy-identity/01-01-PLAN.md
Resume context: the design sessions' handoff lives at
`.paul/handoffs/archive/HANDOFF-2026-11-14.md`; PLANNING.md links every
section to the spec section that holds the detail.

Git strategy: branch `main`; first commit `05847d4` holds `.paul/`.

---
*STATE.md - Updated after every significant action*
*Last updated: 2026-11-14*
