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
Phase: 3 of 10 (Rule engine and campaigns) - COMPLETE (unified)
Plan: 03-01..03-03 applied, unified, phase closed
Status: Phase 3 closed; next action is phase 4 planning (schedule DEBT-022/023)
Last activity: 2026-11-15T01:30:00+07:00 - Unified phase 3 (reflect reviewer, store reconciliation, phase transition)

Progress:
- Milestone: [███░░░░░░░] 30% (3 of 10 phases)
- Phase 1: [██████████] 100%
- Phase 2: [██████████] 100%
- Phase 3: [██████████] 100%
- Phase 4: [░░░░░░░░░░] 0%

## Loop Position

Current loop state:
```
PLAN ──▶ APPLY ──▶ UNIFY
  ✓        ✓        ✓     [Phase 3 closed: 03-01..03-03 unified]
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

Owner decisions D-001 to D-006 are in PROJECT.md Key Decisions and DECISIONS.md (Garage swap, tsc builder retained, Playwright checkpoints, aggregate held protection, OQ11 defaults confirmed unchanged, the rule-engine caller contract).

Also fixed: `.paul/PLANNING.md` is EGM-synced from the spec (do not edit by
hand; change the spec, then re-run the sync); where files differ, the spec
wins. The original V3 plan is archived at
`.paul/archive/PLANNING-v3-original.md`. Never read `.paul/prd.md`
(retired).

### Deferred Issues

24 rows in `.paul/DEBT.toml`, none overdue (done: 001, 002, 008, 009, 011, 012, 015, 016, 018, 020):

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
- DEBT-020: done (the phase 2 tree landed in c43c049).
- DEBT-021: pgboss deployment ordering - the api mode's publishes need the
  schema + app grants before any worker start (owner, blocks phase-5-exit).
- DEBT-022: the phase 4 return integration (issuer credit for
  ENDED/CLOSED, the BUDGET_EXHAUSTED reactivation on returned budget, the
  campaign_earned-on-return treatment per D-006; agent, blocks
  phase-4-exit).
- DEBT-023: postCampaignEarn retry convergence + the threshold crossing
  state (agent, blocks phase-4-exit).
- DEBT-024: the campaigns scheduler jobs (lifecycle + quarterly tier
  recalculation; agent, blocks phase-5-exit).

Pile-up: 14 non-done rows against a budget of 12 - over by 2 (three new
phase-fence rows from the unify reflect). The next PLAN must schedule
DEBT-022 and DEBT-023 (they block phase-4-exit) and add no new rows
without discharging.

### Blockers/Concerns

None blocking planning. The spec's Open Questions 3 to 12 remain open (Q3
design partner, Q4 copy legality, Q5 business model, Q7 plan and team, Q8
hosting, Q9 legal, Q10 partner lookup, Q11 defaults, Q12 ERP formats); OQ11
gates phase 3 and OQ12 gates the format adapters (see ROADMAP.md Gates).

## Session Continuity

Last session: 2026-11-15
Stopped at: Phase 3 (Rule engine and campaigns) complete and unified:
migration 0004, the campaigns module (lifecycle, versions, conflict check,
api.md section 7 routes), the pure rule engine (six kinds, 7-step order,
rounding remainder, return recalculation), budget enforcement (the
cap cut, over_budget_line, the raise payout, thresholds), the simulation,
and the phase suites + demo. 296/296 tests, boot smoke green.
Next action: /paul:plan for Phase 4; schedule DEBT-022 and DEBT-023 (they
block phase-4-exit) and confirm DEBT-003's ERP samples with the design
partner when available. The phase 3 tree is UNCOMMITTED (UNIFIED is not
LANDED) - commit before or during phase 4 planning.
Resume file: .paul/phases/03-rule-engine-campaigns/03-03-SUMMARY.md
Resume context: LEARNINGS L-007/L-011/L-006 validated this phase; L-019
(audit actor uuid) is new; D-006 pins the rule-engine caller contract;
DEBT-021/022/023/024 fence phases 4-5.

Git strategy: branch `main`; first commit `05847d4` holds `.paul/`.

---
*STATE.md - Updated after every significant action*
*Last updated: 2026-11-15*
