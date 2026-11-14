# Project State: Loyalty System

**Note:** a minimal STATE file, created at pause on 2026-11-14. `paul-init`
has not been run, so there is no `PROJECT.md` or `ROADMAP.md` yet. The design
source of truth is `.paul/design/specs/loyalty-system.md`.

## Current Position

*   **Milestone:** pre-build. The design and EGM review (Stages 5 to 9) are
    finished.
*   **Phase:** none started. Next is build order step 1 (tenancy, identity,
    master data, approvals, audit).
*   **Plan:** none.
*   **Loop:** before PLAN.

```
PLAN ──▶ APPLY ──▶ UNIFY
  ○        ○        ○
```

## Debt

7 rows are in `.paul/DEBT.toml`, none overdue. Run
`python ~/.agents/paul-framework/scripts/debt.py --run-checks`.

## Session Continuity

*   **Last session:** 2026-11-14.
*   **Stopped at:** EGM Stage 9 concluded. 32 fixes were applied to the spec
    and three companion files: `api.md`, `schema.md` and `tokens-map.md`.
*   **Next action:** commit `.paul/` with the owner's go-ahead (DEBT-001).
    Then run `paul-init` if needed, then `/paul-plan` for build step 1.
*   **Resume file:**
    `C:/Users/Dell/project/reckitt/.paul/HANDOFF-2026-11-14.md`
*   **Resume context:**
    *   Never read `.paul/prd.md`, which is outdated. The spec and its
        `loyalty-system/` companion files are the source of truth.
    *   Decisions D1 to D6 are fixed. Open Questions 3 to 12 are still open.
        Open Question 11 holds proposed defaults the owner must confirm
        before build step 3.
    *   No code repositories exist yet. There are four planned:
        `loyalty-api`, `loyalty-admin`, `loyalty-shop-app` and
        `loyalty-rep-app`.
*   **Git strategy:** `main`. No commits yet.
