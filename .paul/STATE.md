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
**Current focus:** Phase 3 (Rule engine and campaigns), ready to plan once
DEBT-002 is confirmed

## Current Position

Milestone: v0.1 Initial Release
Phase: 3 of 10 (Rule engine and campaigns) - Planning
Plan: 03-01..03-03 created, awaiting approval
Status: Phase 3 plans drafted; DEBT-002 discharged (D-005, the OQ11 defaults are confirmed facts)
Last activity: 2026-11-14T23:10:00+07:00 - Created the three phase 3 plans after the OQ11 confirmation

Progress:
- Milestone: [██░░░░░░░░] 20% (2 of 10 phases)
- Phase 1: [██████████] 100%
- Phase 2: [██████████] 100%
- Phase 3: [░░░░░░░░░░] 0%

## Loop Position

Current loop state:
```
PLAN ──▶ APPLY ──▶ UNIFY
  ○        ○        ○     [Phase 3: plans created, awaiting approval]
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

Owner decisions D-001 to D-005 are in PROJECT.md Key Decisions and DECISIONS.md (Garage swap, tsc builder retained, Playwright checkpoints, aggregate held protection, OQ11 defaults confirmed unchanged).

Also fixed: `.paul/PLANNING.md` is EGM-synced from the spec (do not edit by
hand; change the spec, then re-run the sync); where files differ, the spec
wins. The original V3 plan is archived at
`.paul/archive/PLANNING-v3-original.md`. Never read `.paul/prd.md`
(retired).

### Deferred Issues

20 rows in `.paul/DEBT.toml`, none overdue (done: 001, 008, 009, 011, 012):

- DEBT-002: confirm Open Question 11 defaults before phase 3 (owner,
  blocks phase-3-exit).
- DEBT-003: ERP sample exports, Open Question 12 (owner).
- DEBT-004: pilot-gate decision and exit values; open, blocks the pilot
  milestone (owner).
- DEBT-005: OpenDesign batch for the "needs design" routes (agent; needs the
  OpenDesign MCP reconnected with /mcp).
- DEBT-006: visual blocker B1, spec section 14a (agent).
- DEBT-007: ZO-5 shared brand-switcher package or duplication (owner).
- DEBT-010: api.md contract deviations at the next api.md review (agent).
- DEBT-013: MinIO-vs-Garage spec reconciliation at spec review (owner).
- DEBT-014: first observed CI run (owner).
- DEBT-015: L-007 lint-first experiment on the next gated migration (agent).
- DEBT-016: L-006 experiment (fixes land with a wired gate) in phase 3 (agent).
- DEBT-017: L-004 experiment (serialized delegates) in phase 3 (agent).
- DEBT-018: fundBudget/earnTopup/openingBalance suites before phase 3 wires
  callers (agent, blocks phase-3-exit).
- DEBT-019: ledger partition horizon (2027-03-01) + orphan measurement;
  renewal owner is the phase 5 cron (agent, blocks phase-5-exit).
- DEBT-020: COMMIT the phase 2 ledger deliverables - UNIFIED is not LANDED;
  28 paths uncommitted (owner, before phase 3 planning).

Pile-up: 15 non-blocking-equivalent rows against a budget of 12 - over
budget. The next PLAN must schedule DEBT-002 and DEBT-018 and add no new
rows without discharging.

### Blockers/Concerns

None blocking planning. The spec's Open Questions 3 to 12 remain open (Q3
design partner, Q4 copy legality, Q5 business model, Q7 plan and team, Q8
hosting, Q9 legal, Q10 partner lookup, Q11 defaults, Q12 ERP formats); OQ11
gates phase 3 and OQ12 gates the format adapters (see ROADMAP.md Gates).

## Session Continuity

Last session: 2026-11-14
Stopped at: Phase 3 plans 03-01..03-03 drafted and awaiting approval. The
OQ11 gate cleared first: the owner confirmed every default unchanged
(D-005), the spec's proposal sentence is amended, DEBT-002 discharged.
Plans: 03-01 migration 0004 + campaigns module (lifecycle, versions,
conflict check, api.md section 7 routes); 03-02 the pure rule engine (six
rule kinds, 7-step order, rounding remainder, return recalculation);
03-03 budget service + simulation + the phase suites + the DEBT-018
coverage suites + the demo.
Next action: Review and approve the plans, then run
/paul:apply .paul/phases/03-rule-engine-campaigns/03-01-PLAN.md
Resume file: .paul/phases/03-rule-engine-campaigns/03-01-PLAN.md
Resume context: LEARNINGS L-012..L-018 (unify panel candidates) are this
phase's verification obligations; DEBT-016/017 (rsi experiments) and
DEBT-018 (coverage suites) are 03-03 obligations; the tree is landed
through 8779f8e.

Git strategy: branch `main`; first commit `05847d4` holds `.paul/`.

---
*STATE.md - Updated after every significant action*
*Last updated: 2026-11-14*
