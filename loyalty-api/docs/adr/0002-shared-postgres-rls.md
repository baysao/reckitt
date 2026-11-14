# ADR 0002: One shared PostgreSQL database with row-level security that fails closed

- Status: Accepted
- Date: 2026-11-14
- Owner: project owner
- Decision: D2

## Context

Every brand is a separate tenant. The deployment model had to decide how
tenants are isolated. A database per brand gives physical separation, an
encryption key per brand and per-brand backup and restore, but schema
changes run once per brand and can fail partway, splitting a multi-brand
distributor file writes to several databases with no shared transaction, and
the running cost per brand is higher. A shared setup by default with paid
dedicated stacks for large brands was also considered, but it creates two
operating modes, turns shop identity into a cross-network dependency, and
needs routing between stacks for distributors shared across them.

## Decision

There is one shared deployment and one shared PostgreSQL 16 database.
`tenant_id` is the first column of every tenant table's primary key and of
every unique key. Every tenant table has `ENABLE ROW LEVEL SECURITY` and
`FORCE ROW LEVEL SECURITY`, and the policy
`tenant_id = current_setting('app.tenant_id', true)::uuid`. Every request
and every job opens its transaction by setting `app.tenant_id` with
`SET LOCAL`. When the setting is missing, `current_setting(..., true)`
returns NULL, the comparison is never true, so the query returns no rows and
every write is rejected. A forgotten tenant setting therefore shows nothing
instead of everything.

Tables are owned by a separate `schema_owner` role that the application
never connects as, so ownership cannot bypass the policy. The application
connects as a role without `BYPASSRLS`. A separate `platform_ops` role with
`BYPASSRLS` and its own credentials is used only by named platform jobs,
such as multi-brand file split and platform reconciliation, and every use is
written to the audit log. Isolation does not stop at the database: object
storage paths start with the tenant, export files are signed for the tenant's
users only, and notification jobs carry `tenant_id`.

## Consequences

With decisions D3 and D4, every piece of money state sits in one database.
That buys simple, transactional correctness, and the cost is that the
database becomes the single point of failure and the single point of
contention for every brand. The spec manages that cost with per-tenant job
concurrency limits, per-tenant API rate limits, a statement timeout on
report queries, and reports run on the read replica. Because `tenant_id` is
first in every key, moving one brand to its own database later would be a
data export, not a redesign, so the decision is revisitable if a brand's
procurement ever requires physical separation.
