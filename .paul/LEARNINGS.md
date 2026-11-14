# Learnings

<!--
Rules (paul-unify enforces these; keep them in this header):
- One row per lesson. Before adding a row, look for one with the same cause:
  a hit on it bumps `hits`, it is not a new row.
- `hits` counts independent occasions. A restatement of the same evidence by a
  later reflect pass is not a new occasion and does not bump it.
- status: candidate | validated | rejected
  candidate -> validated only at hits >= 3, or on a passing check, an explicit
  user confirmation, or a reviewer confirmation (rsi: a passing experiment).
  Never on reflection alone.
- applies-to: the loop stage where the rule acts: plan | apply | verify | unify | research.
  paul-plan turns every candidate into a Verification check at that stage
  (research rows only on research plans) and every validated row into a plan Fact.
- Ceiling: at most 30 active rows; archive the oldest below "## Archive".
- Expiry: prune a validated row not hit in 5 plans (move it to the archive).
- Experiments: a candidate that needs a before-and-after test gets an rsi run;
  its record lives at `.paul/experiments/<id>.md`.
-->

| id | status | rule | applies-to | hits | last-hit | evidence |
|----|--------|------|------------|------|----------|----------|
| L-001 | validated | The docker engine lives in the WSL Ubuntu distro: drive it with `wsl.exe -e bash -c "cd /mnt/c/<path> && sudo -n docker compose ..."` (sudo -n required for the docker socket). The Windows `wslc` CLI has no compose subcommand. WSL DNS was repaired via /etc/systemd/resolved.conf.d/loyalty-dns.conf (8.8.8.8, 1.1.1.1; wsl.conf has generateResolvConf = false). | apply | 1 | 01-01 | 01-01: compose up verified through this path after wslc compose failed |
| L-006 | candidate | An artifact without a trigger is not a fix: a decision record, config file, experiment record or state commit that nothing enforces is testimony, not a fix. Every fix lands with its gate wired (script in package.json, step in CI, row in DEBT.toml with a check that fails until the durable fix lands). | unify | 1 | 01-04 | phase 1 reflect panel: DEBT-009's typecheck existed unwired, DEBT-011's check passed on the manual workaround, the spec still said MinIO after D-001, CI authored but never run, preferences corrected three times and persisted nowhere - six findings, one pattern |
| L-005 | validated | Compile-green does not imply DI-green: a Nest constructor param typed as an interface or array needs @Inject or @Optional, and only a boot check catches the break. Run node scripts/boot-smoke.mjs (boots api mode, polls /v1/health, fails on UnknownDependenciesException) after pnpm build in every plan's verification. | apply | 1 | 01-03 | 01-03 qualification: 107 green tests hid a DI break (ShopIdentityService deps param without @Inject); boot smoke caught it, mutation probe re-confirmed (staff deps Inject removed -> smoke exits 1) |
| L-003 | validated | Test files import src as ../../src/common/... (two levels) and tsconfig.json excludes test/, so a wrong import depth passes tsc --noEmit and fails only when vitest loads the suite. Mechanical fix candidate: a dedicated test typecheck (tsconfig.test.json covering test/ + src/) run before claiming a plan done. | apply | 1 | 01-02 | 01-02 task 3: tsc passed while vitest could not load auth.spec.ts (import depth); experiment attempted and deferred with DEBT-009 (rerun once plan 01-03 lands; record at .paul/experiments/L-003.md) |
| L-004 | candidate | At most one background delegate runs at a time in this environment: two concurrent agents exceed the user's concurrency limit and get stopped. Serialize delegated work or run it in the main thread. | apply | 1 | 01-02 | 01-02 task 1: the migration delegate was stopped with "user concurrency limit exceeded" while the kernel delegate ran |
| L-002 | validated | Docker Hub serves 401 for the minio/* repos from this network (raw registry API with a valid token; quay.io 401 too) and the dl.min.io aistor binary is license-gated. Superseded for local dev by the Garage swap (DECISIONS D-001): the local minio images were removed; production hosting stays under OQ8. | apply | 1 | 01-01 | 01-01 task 2: bucket with object lock created only after the local build; Docker Hub pull path re-verified failing; extends 2026-11-14 Garage swap |

## Archive

| id | status | rule | applies-to | hits | last-hit | evidence |
|----|--------|------|------------|------|----------|----------|
