# ADR 0004: Events are pg-boss jobs created in the same transaction

- Status: Accepted
- Date: 2026-11-14
- Owner: project owner
- Decision: D4

## Context

Background work such as file parsing, notifications and points expiry needs
a queue, and an event raised by a business change must never be lost between
the write and the job. BullMQ on Redis was the original plan: it is mature,
fast, well supported with NestJS and has good dashboards, but queuing a job
and committing the ledger cannot happen in one transaction, processing one
shop's jobs in order is a paid feature, and losing Redis loses jobs
silently. Splitting queues by risk, money jobs on PostgreSQL and
notifications on Redis, was also considered, but two queue systems to run
mean a job put on the wrong queue breaks the safety guarantee.

## Decision

Events are pg-boss jobs on the PostgreSQL-backed queue, created in the same
transaction and on the same database connection as the business change.
There is no outbox table and no relay process. Redis keeps only cache, rate
limits and sessions, so nothing needed for correctness depends on it.

## Consequences

An event and its cause commit together or not at all, so no event is lost
after a committed business change and no event exists for a rolled-back
change. Losing Redis loses nothing that matters for correctness. Queue
tables live in the same database as the ledger, which shares the load and
failure surface recorded in ADR 0002. Every queue is created when a worker
starts, and the PostgreSQL database remains the single point of failure and
contention for the platform.
