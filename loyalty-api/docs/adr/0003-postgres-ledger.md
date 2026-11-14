# ADR 0003: The ledger lives only in PostgreSQL as double-entry postings

- Status: Accepted
- Date: 2026-11-14
- Owner: project owner
- Decision: D3

## Context

Points must be exact. No invoice line may earn points twice, no redemption
may spend points twice, and the brand's Finance team must be able to
reconcile the ledger to the last point with a daily difference of zero
points. The design had to decide where the ledger lives.

A dedicated ledger engine such as TigerBeetle enforces double-entry,
duplicate rejection and holds with timeouts, but it is a second data store
with its own retention duties, it needs an outbox between PostgreSQL and the
ledger, it has no row-level security for tenant isolation, and there is
little local operating experience with it. An open-source ledger service
such as Formance Ledger running on PostgreSQL has double-entry built in but
is a separate service with the same commit-across-two-systems problem and
adds lock-in to its API and roadmap.

## Decision

The ledger lives only in PostgreSQL, as double-entry postings. Every
business event is one ledger transaction with two or more postings whose
points add up to zero, together with the balance projection, holds and
points lots, all in the same transaction as the business change. Idempotency
is enforced per transaction type with a unique key on the transaction.

## Consequences

The double-entry rules are our code, and they are covered by the
reconciliation tests in the Verification Plan. Together with decisions D2
and D4, all money state sits in one PostgreSQL database, which keeps every
points operation atomic with the business change that caused it. The cost,
already recorded in ADR 0002, is that this database is the single point of
failure and contention for every brand.
