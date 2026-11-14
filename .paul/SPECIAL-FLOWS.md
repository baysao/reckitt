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
| first design/UI session of any phase | /design-doctrine | required | per-task | at the start of UI work in a phase | uxui kit preset |
| creating or changing a color palette, type scale, spacing, or theme (design-tokens.json) | /design-tokens | required | per-task | before token work; kit gates take the DTCG file by path | uxui kit preset |
| speccing a new component (before code) | /design-component | required | per-task | before component code is written | uxui kit preset |
| implementing component code (not page composition) | /design-code | required | per-task | when component code is written | uxui kit preset |
| every UI phase, before exit | /a11y-audit | required | per-task | before a UI phase exits | uxui kit preset |
| UNIFY evidence on every UI phase | /design-gate | required | unify | render checks need Node 22 and a Chrome (`npx playwright install chrome`); the kit's file-based checks run anywhere | uxui kit preset |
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

None configured.

| Phase | Additional Skills | Notes |
|-------|-------------------|-------|

---

## Templates & Assets

None configured.

| Asset Type | Location | When Used |
|------------|----------|-----------|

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
| 2026-11-14 | Post-apply chain made explicit: SUMMARY.md, then /cstack-reflect, then /rsi, all required after every plan's APPLY | User rule: each applied plan must close with summary, cstack-reflect, rsi |
| 2026-11-14 | Fresh generation: pstack preset, uxui kit preset, Backend, Flutter, Admin and Quality skill sets | /paul:init re-run importing the EGM-synced PLANNING.md; /seed launch default integrations |

---
*Generated by `/paul:flows` or `/paul:init`*
