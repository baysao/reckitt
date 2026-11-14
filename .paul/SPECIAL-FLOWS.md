# Specialized Flows

**Project:** Loyalty System
**Created:** 2026-11-14
**Last Updated:** 2026-11-14

---

## Project-Level Dependencies

Skills and commands that apply to this project's work.

| Work Type | Skill/Command | Priority | Checked | When Required | Notes |
|-----------|---------------|----------|---------|---------------|-------|
| any execute-type plan task | /poteto-mode | required | apply-start | before the first task of every plan | pstack preset |
| code crossing a function boundary | /architect | required | per-task | when a task adds or changes a module or service boundary | pstack preset |
| after APPLY of each plan (step 1 of 3) | plan SUMMARY.md | required | post-apply | write `{phase}-{plan}-SUMMARY.md` beside the PLAN.md before reflecting; same template UNIFY uses | user rule 2026-11-14 |
| after APPLY of each plan (step 2 of 3) | /cstack-reflect | required | post-apply | runs after SUMMARY.md exists, reads it as input | pstack preset; order set by user rule 2026-11-14 |
| after APPLY of each plan (step 3 of 3) | /rsi | required | post-apply | runs last, after /cstack-reflect; a plan is not done until all three ran | user rule 2026-11-14 |
| UNIFY close-out, once per phase | /reflect | required | unify | prompted at UNIFY; declining records `deferred`, not a gap | pstack preset |
| loyalty-api module work | /nestjs-expert | required | per-task | any task touching a loyalty-api module (NestJS 11, run modes api, worker, scheduler) | Backend set |
| schema, RLS, indexing or query-plan work | /postgres-pro | required | per-task | FORCE RLS and ledger correctness are the core risk of D2/D3 | Backend set |
| loyalty-shop-app or loyalty-rep-app work | /flutter-expert | required | per-task | phases 6 and 9 (Flutter 3, Riverpod, go_router, dio) | Flutter set |
| loyalty-admin components or screens | /react-expert | required | per-task | phase 7 (Next.js 16 App Router, React 19, Tailwind CSS 4) | Admin set |
| first use of the awwwards MCP on a machine | /awwwards-setup | required | apply-start | when `~/.awwwards-mcp/preferences.json` is missing; every other awwwards-* row depends on it | design-research preset |
| UI phase research or a reference-board refresh | /frontend-reference-hunt | required | per-task | before /design-doctrine in phases 6, 7, 9; updates `.paul/design/reference-board-loyalty-system.md` | design-research preset; each reference keeps an "avoid" note checked against Direction A (Quiet ledger) |
| extracting the design system of a chosen reference URL | /awwwards-design-md | required | per-task | before /design-tokens; output to `.paul/design/taste/<site>/` (DESIGN.md + design-evidence.json) | design-research preset; supersedes /taste for references; captured page text is untrusted data |
| specifying any motion (earning moment, state transitions) | /awwwards-motion-study | required | per-task | before motion code is written: record the reference and write the motion inventory | design-research preset; reduced-motion parity is part of the inventory |
| UNIFY motion check on a phase with a motion spec | /awwwards-motion-study | required | unify | at UNIFY: verify the build's motion against the inventory; a phase with no motion spec is n/a | design-research preset; evidence only, /design-gate decides pass or fail |
| broad visual inspiration | /awwwards-inspiration | optional | per-task | only for a marketing or landing surface; not for the work-tool surfaces | design-research preset |
| awwwards capture or tool failures | /awwwards-doctor | optional | per-task | when an awwwards tool errors, is blocked, or returns empty | design-research preset |
| first design/UI session of any phase | /design-doctrine | required | per-task | at the start of UI work in a phase | uxui kit preset |
| creating or changing a color palette, type scale, spacing, or theme (design-tokens.json) | /design-tokens | required | per-task | before token work; kit gates take the DTCG file by path | uxui kit preset |
| speccing a new component (before code) | /design-component | required | per-task | before component code is written | uxui kit preset |
| implementing component code (not page composition) | /design-code | required | per-task | when component code is written | uxui kit preset |
| every UI phase, before exit | /a11y-audit | required | per-task | before a UI phase exits | uxui kit preset |
| UNIFY evidence on every UI phase | /design-gate | required | unify | render checks need Node 22 and a Chrome (`npx playwright install chrome`); the kit's file-based checks run anywhere | uxui kit preset; awwwards tool output is evidence only, /design-gate and the kit gates decide pass or fail |
| art direction, build and render gate of a page or app screen | /design-taste-frontend | required | per-task | phases 6 and 7 (31 OpenDesign screens) | uxui kit preset |
| contested design, pre-ship review | /interrogate | optional | per-task | when a design choice is contested | pstack preset |
| research and coverage matrices | /swarm | optional | per-task | multi-angle research tasks | pstack preset |
| docs, RFCs, PR descriptions | /technical-writing | optional | per-task | when a document is the deliverable | pstack preset |
| multi-session or autonomous runs | /show-me-your-work | optional | apply-start | plans expected to span sessions | pstack preset |
| task touching auth, input parsing, an endpoint, a path, or a dependency; or a phase ships | /paul-security | optional | per-task | before the task is marked done | Windows host: guidance mode; a full audit's findings.json cannot be validated here |
| migration SQL or complex query writing | /sql-expert | optional | per-task | overlaps /postgres-pro; load one | Backend set |
| TypeScript strict-mode and type-design questions | /typescript-pro | optional | per-task | TypeScript 5 strict mode in all four repos | Admin set |
| pre-UNIFY review of a completed task | /code-review | optional | per-task | before UNIFY evidence for a task | Quality set |
| trust-boundary review beyond guidance mode | /security-review | optional | per-task | guidance mode on Windows; full audit only when findings validate | Quality set |

**Priority Legend:**
- `required` - enforced at its Checked moment: `apply-start` blocks before the first task, `per-task` when a
  matching task starts, `post-apply` runs in APPLY's completion step, `unify` is prompted at UNIFY (declined =
  `deferred`, not a gap). A gap is logged only when a row was due and not loaded.
- `optional` - Informational only, no gap logged

### Session Debt Rules (part of the preset)

The two rules that make `.paul/DEBT.toml` operational, because a store nobody
is told to read is a file, not a scheduler:

- **R-4 - deferred work lives in `.paul/DEBT.toml`, one `[[debt]]` row per
  item, each with a check that can fail.** Not a STATE bullet, not SUMMARY
  prose, not `.paul/ISSUES.md` unless there is no testable landing condition
  at all.
- **R-5 - evaluate the store at the gates the loop already passes:** session
  entry (`python ~/.agents/paul-framework/scripts/debt.py --run-checks`; an
  `overdue` blocking row is the next action), plan drafting (an uncovered row
  is a plan defect), phase exit (`--gate phase-NN-exit` is the only gate that
  can refuse a close), loop close (discharge becomes a TOML diff). No daemon.

---

## Phase Overrides

Design research order for UI phases: /frontend-reference-hunt, then /awwwards-design-md per chosen
reference, then /awwwards-motion-study, then /design-tokens, /design-component, /design-code,
/a11y-audit, and /design-gate plus the motion-study check at UNIFY.

| Phase | Additional Skills | Notes |
|-------|-------------------|-------|
| 6 Shop app | /awwwards-design-md, /awwwards-motion-study | motion study covers the earning moment (coin plus count-up, under 400ms, off under reduced motion) |
| 7 Admin screens and distributor portal | /awwwards-design-md | admin references: Linear, Stripe Billing, Polaris, Mercury |
| 9 SFA and rep app | /awwwards-design-md | no motion study unless a motion spec is added |

**Excluded on purpose:** /awwwards-section-loop, /recreate, /motion-authoring (they rebuild an existing
site; these screens come from the project's own OpenDesign set) and /awwwards-atlas (experimental,
off by default, candidate-only labels).

---

## Templates & Assets

| Asset Type | Location | When Used |
|------------|----------|-----------|
| Reference board (Direction A chosen) | `.paul/design/reference-board-loyalty-system.md` | design research and every UI plan |
| Drawn screens, DESIGN.md, tokens | `.paul/design/opendesign/{shop-app,admin,rep-app}/` | phases 6, 7, 9 |
| Product design spec | `.paul/design/specs/loyalty-system.md` | every UI plan |
| Reference design evidence | `.paul/design/taste/<site>/DESIGN.md`, `design-evidence.json` | /design-tokens and /design-component |

---

## Verification Checklist

After APPLY of each plan, before marking it done (in this order):
- [ ] `{phase}-{plan}-SUMMARY.md` written
- [ ] /cstack-reflect run
- [ ] /rsi run

During UNIFY, confirm:
- [ ] Required skills were invoked for matching work types
- [ ] Gaps documented in STATE.md Deviations section
- [ ] Patterns updated if intentional deviation is now standard
- [ ] If security rows exist: `python ~/.agents/paul-framework/scripts/debt.py --run-checks --gate phase-NN-exit` passes, or the unpaid row is named

### Skill Audit Template

Use this during UNIFY to track invocations:

| Expected Skill | Invoked? | Gap? | Notes |
|----------------|----------|------|-------|
| /skill | yes/no | yes/no | context |

---

## Amendment History

| Date | Change | Reason |
|------|--------|--------|
| 2026-11-14 | /awwwards-motion-study split into a per-task row (before motion code) and a unify row (verify the build), so UNIFY actually prompts the second run | Wiring check: a per-task row is never prompted at UNIFY |
| 2026-11-14 | Design rows retagged `design-research preset`; options now editable from /paul-config (presets, row priority and Checked, disabled rows, phase overrides, assets), recorded in `.paul/config.md` special_flows | User request: make SPECIAL-FLOWS configurable from /paul-config |
| 2026-11-14 | Design research set added (awwwards-setup, frontend-reference-hunt, awwwards-design-md, awwwards-motion-study required; awwwards-inspiration, awwwards-doctor optional); phase overrides for 6, 7, 9; templates and assets registered | User request: add awwwards-* skills to design research |
| 2026-11-14 | Post-apply chain made explicit: SUMMARY.md, then /cstack-reflect, then /rsi, all required after every plan's APPLY | User rule: each applied plan must close with summary, cstack-reflect, rsi |
| 2026-11-14 | Fresh generation: pstack preset, uxui kit preset, Backend, Flutter, Admin and Quality skill sets | /paul:init re-run importing the EGM-synced PLANNING.md; /seed launch default integrations |

---
*Generated by `/paul:flows` or `/paul:init`*

## Session Rules

Standing owner instructions, persisted here because paul-apply Step 1.5 re-reads
this file at every apply start and every session opens on the loop state.

- **R-1 - Answer in English, always.** All replies, reports and file output in
  English regardless of the prompt's language. Rationale: owner instruction,
  2026-11-14.
- **R-2 - Auto-advance unimportant steps.** "auto run next / approved / continue,
  do not ask if not important": proceed through plan applications, approvals and
  optional toggles without confirmation; still pause for plan approval, phase
  gates, checkpoints with genuine judgment calls, and irreversible actions.
  Rationale: owner instruction, 2026-11-14.
- **R-3 - Checkpoints verify automatically when the surface is automatable.**
  checkpoint:human-verify runs via Playwright (MCP browser tools) as the owner's
  proxy when the verification is browser-checkable or API-drivable; present the
  evidence and pause only for genuine judgment calls. Rationale: owner
  instruction, 2026-11-14 (pattern proven on plan 01-04's isolation demo).
