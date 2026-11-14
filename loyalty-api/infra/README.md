# Infrastructure requirements

This file states what the loyalty platform needs from infrastructure. It
does not choose a provider. Provider-specific modules are written after
Open Question 8 (hosting) is answered; until then this list is the contract
any provider design must satisfy.

## Requirements

| Requirement | Detail |
|---|---|
| Managed PostgreSQL | PostgreSQL 16 with high availability, point-in-time recovery, and a read replica. One shared database with row-level security (D2). |
| Container runtime | Runs three deployments built from this repository: api, worker, and scheduler. |
| Write-once bucket | Object storage with object lock enabled, for raw invoice files and exports. |
| Managed Redis | For rate limits and sessions only. Jobs stay in PostgreSQL (D4). |
| SFTP endpoint | One folder per distributor for nightly invoice files. |
| Secrets storage | Holds database, bucket, SFTP, and partner credentials. |

## Non-goals

- No provider choice in this file, and no terraform or staging environment
  in this plan, because Open Question 8 is open.
- No partner integration here. The fake partner servers in `test/fakes/`
  stand in for UrBox and Got It locally.
