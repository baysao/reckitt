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
Phase: 3 of 10 (Rule engine and campaigns)
Plan: Not started
Status: Ready to plan (phase 2 unified; exit gate clear)
Last activity: 2026-11-14T22:06:48+07:00 - Phase 2 complete, transitioned to Phase 3

Progress:
- Milestone: [██░░░░░░░░] 20% (2 of 10 phases)
- Phase 1: [██████████] 100%
- Phase 2: [██████████] 100%
- Phase 3: [░░░░░░░░░░] 0%

## Loop Position

Current loop state:
```
PLAN ──▶ APPLY ──▶ UNIFY
  done     done     done  [Phase 2 unified; loop closed; ready for next PLAN]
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

Owner decisions D-001 to D-004 are in PROJECT.md Key Decisions and DECISIONS.md (Garage swap, tsc builder retained, Playwright checkpoints, aggregate held protection).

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
Stopped at: Phase 2 (Ledger) complete and unified: migration 0003, the
ledger service core (eleven methods), the points-lot engine, the
test:ledger gate, and the step 2 demo (stored=300 rebuilt=300
equal=true). 247/247 tests, boot smoke green, 12/12 acceptance criteria.
The unify reflect panel corrected two module defects (expire sizing from
unlocked reads; the redeem hold double-count) and repaired the fixture
scar tissue they had left (15 dangling holds); the held-points-still-exist
identity now gates the invariants suite.
Next action: /paul:plan for Phase 3; the owner must confirm DEBT-002
(Open Question 11 defaults) first, per the ROADMAP gate. The phase 2 tree
is LANDED: commit c43c049 carries the deliverables (DEBT-020 discharged,
16 deliverable files tracked).
Resume file: .paul/ROADMAP.md
Resume context: LEARNINGS L-007 to L-018 are phase 2's lessons (L-008,
L-009, L-010 validated; L-012..L-018 candidates from the unify panel).
Experiment debt waiting: DEBT-015 (next migration), DEBT-016 and DEBT-017
(phase 3). D-004 pins expire's aggregate held protection.

Git strategy: branch `main`; first commit `05847d4` holds `.paul/`.

---
*STATE.md - Updated after every significant action*
*Last updated: 2026-11-14*
