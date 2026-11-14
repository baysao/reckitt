/**
 * Campaign overlap warning (spec: "A warning when a campaign overlaps
 * another in time and scope"). Pure: no database access, the caller loads
 * the campaigns. An overlap is a warning, never a refusal.
 */

export interface CampaignScope {
  readonly channels?: readonly string[];
  readonly outlet_types?: readonly string[];
  readonly territories?: readonly string[];
  readonly distributors?: readonly string[];
}

export interface CampaignSummary {
  readonly campaignId: string;
  readonly name: string;
  readonly status: string;
  readonly scope: CampaignScope;
  readonly startsOn: string;
  readonly endsOn: string;
}

export interface CampaignOverlap {
  readonly campaign_id: string;
  readonly name: string;
  readonly status: string;
  readonly starts_on: string;
  readonly ends_on: string;
}

/**
 * An empty scope array means unrestricted (all channels/outlet types/
 * territories/distributors): a tenant with one brand rarely narrows scope,
 * and "empty = all" keeps an unspecified scope from silently excluding
 * everything.
 */
function scopeIntersects(a: CampaignScope, b: CampaignScope): boolean {
  return dimensionIntersects(a.channels, b.channels)
    && dimensionIntersects(a.outlet_types, b.outlet_types)
    && dimensionIntersects(a.territories, b.territories)
    && dimensionIntersects(a.distributors, b.distributors);
}

function dimensionIntersects(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (!a || a.length === 0 || !b || b.length === 0) {
    return true;
  }
  return a.some((value) => b.includes(value));
}

function periodsOverlap(startsOnA: string, endsOnA: string, startsOnB: string, endsOnB: string): boolean {
  return startsOnA <= endsOnB && startsOnB <= endsOnA;
}

/**
 * The campaigns (excluding the candidate itself) whose period AND scope
 * overlap the candidate's. Periods are ISO dates; the grace period is NOT
 * part of the overlap (it extends acceptance of invoices, not the campaign
 * window).
 */
export function findOverlaps(candidate: { campaignId: string; scope: CampaignScope; startsOn: string; endsOn: string }, others: readonly CampaignSummary[]): CampaignOverlap[] {
  return others
    .filter((other) => other.campaignId !== candidate.campaignId)
    .filter((other) => periodsOverlap(candidate.startsOn, candidate.endsOn, other.startsOn, other.endsOn))
    .filter((other) => scopeIntersects(candidate.scope, other.scope))
    .map((other) => ({
      campaign_id: other.campaignId,
      name: other.name,
      status: other.status,
      starts_on: other.startsOn,
      ends_on: other.endsOn,
    }));
}
