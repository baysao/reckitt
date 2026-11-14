# ADR 0005: One shared shop app and one shared rep app, each with a brand switcher

- Status: Accepted
- Date: 2026-11-14
- Owner: project owner
- Decision: D5

## Context

Shops and sales reps may work with several brands. Branded apps were
considered: a branded app per brand, or shared apps plus paid branded apps
for large brands. Brands would get their own store presence and
notifications, which is a stronger selling point, but a shop with three
brands would install three apps, which undoes most of decision D1. Store
review work grows with each brand, and app stores may reject near-identical
template apps.

## Decision

There is one shared shop app and one shared rep app, each with a brand
switcher. A shop owner logs in once and the app lists the memberships
linked to the shop identity. Choosing a brand issues a session scoped to
that membership. A rep is a staff user with the Rep role and follows the
same pattern.

## Consequences

The two apps share no code package other than the design tokens. Login,
brand switcher and theme glue are duplicated in each app, and this
duplication is the accepted cost of decisions D5 and D6 combined. A brand
does not get its own store presence, so the selling story for large brands
relies on the platform app rather than a branded one. Whether the brand
switcher should later become a shared package is deferred question ZO-5.
