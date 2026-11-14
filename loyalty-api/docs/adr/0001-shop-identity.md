# ADR 0001: One platform shop identity with a membership per brand

- Status: Accepted
- Date: 2026-11-14
- Owner: project owner
- Decision: D1

## Context

A shop, such as a pharmacy, a clinic, a wholesaler, a grocery store or a
convenience store, may sell the products of several brands on the platform.
Each brand is a separate tenant and must never see another brand's data. The
design had to choose where shop identity lives when one shop works with
several brands.

Two alternatives were considered. A separate shop account per brand gives
the strongest separation, but a shop that sells three brands would sign up
and be verified three times, every new brand's sign-up would start from
zero, and a single shared shop app would be impossible. Separate brand
accounts with an optional link were also considered, but they create two
identity levels, require consent and link flows, and carry the most identity
work of the options.

## Decision

There is one platform `shop_identity`, linked to a `shop_membership` per
brand. The platform owns the identity and the cross-brand links. Each brand
owns its memberships. A brand's users can see the membership rows of their
own tenant only and can never list which other brands a shop belongs to.

A shop owner logs in once with phone and one-time code. The app lists the
memberships linked to that identity, and choosing a brand issues a token
scoped to `shop_identity_id`, `tenant_id` and `membership_id`. Linking a
shop to a brand happens when the brand imports its shop list, a rep
activates the shop at the counter, or the shop self-registers. The match is
confirmed with a one-time code sent to the shop owner, and the brand never
learns whether the identity already existed.

## Consequences

The platform holds the cross-brand links and is responsible for protecting
them. `shop_identity` is personal data controlled by the platform, while
each brand is the controller of its own membership data. The data
processing terms must say so; this is a legal dependency (Open Question 9).
Phone numbers are encrypted in their columns with a blind index for
matching. The alternative costs, one sign-up and one verification per shop
for the whole platform, are accepted in exchange for one shared app and one
login.
