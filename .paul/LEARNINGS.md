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
| L-002 | validated | Docker Hub serves 401 for the minio/* repos from this network (raw registry API with a valid token; quay.io 401 too) and the dl.min.io aistor binary is license-gated. Superseded for local dev by the Garage swap (DECISIONS D-001): the local minio images were removed; production hosting stays under OQ8. | apply | 1 | 01-01 | 01-01 task 2: bucket with object lock created only after the local build; Docker Hub pull path re-verified failing; extends 2026-11-14 Garage swap |

## Archive

| id | status | rule | applies-to | hits | last-hit | evidence |
|----|--------|------|------------|------|----------|----------|
