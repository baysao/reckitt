# ADR 0006: Four repositories, one per deployable

- Status: Accepted
- Date: 2026-11-14
- Owner: project owner
- Decision: D6

## Context

The platform ships a NestJS backend, a Next.js web admin and distributor
portal, and two Flutter apps. A monorepo, or two repositories split by
toolchain, TypeScript and mobile, was considered. A change that cuts across
API and clients could ship in one commit and the admin could import the rule
engine directly, but two toolchains would share one repository, CI would
have to work out which apps a change affects, and everyone would have access
to everything.

## Decision

There are four repositories, one per deployable: `loyalty-api`,
`loyalty-admin`, `loyalty-shop-app` and `loyalty-rep-app`. The rule engine
lives only in `loyalty-api`. Only the API contract is shared, as generated
clients at pinned versions: the admin consumes the OpenAPI contract, and each
Flutter app generates its own Dart client from the pinned `openapi.json`.
The admin never imports the rule engine; campaign simulation calls the API.

## Consequences

Version drift is contained by two rules: the rule engine exists in exactly
one repository, and the only thing shared between repositories is the
contract, from which clients are generated. The accepted cost is that a
change cutting across API and clients now needs coordinated releases across
repositories instead of one commit. The two Flutter apps also duplicate
login, brand switcher and theme glue, as recorded in ADR 0005.
