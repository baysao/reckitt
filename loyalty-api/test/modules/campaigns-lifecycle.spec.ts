import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_TRANSITIONS,
  CampaignStatus,
  CampaignTrigger,
  InvalidTransitionError,
} from '../../src/modules/campaigns/campaigns.service';
import { CampaignSummary, findOverlaps } from '../../src/modules/campaigns/conflict-check';

/**
 * The lifecycle unit suite (plan 03-01): every legal edge of the spec's
 * state table lands in its target, every unlisted (state, trigger) pair is
 * refused with INVALID_TRANSITION, and the overlap warning is a warning
 * (scope-and-time), never a refusal.
 */

const LEGAL: readonly (readonly [CampaignStatus, CampaignTrigger, CampaignStatus])[] = [
  ['DRAFT', 'submit', 'PENDING_APPROVAL'],
  ['DRAFT', 'edit', 'DRAFT'],
  ['PENDING_APPROVAL', 'approve', 'APPROVED'],
  ['PENDING_APPROVAL', 'reject', 'REJECTED'],
  ['REJECTED', 'edit', 'DRAFT'],
  ['APPROVED', 'activate', 'ACTIVE'],
  ['ACTIVE', 'exhaust', 'BUDGET_EXHAUSTED'],
  ['ACTIVE', 'pause', 'PAUSED'],
  ['ACTIVE', 'end', 'ENDED'],
  ['BUDGET_EXHAUSTED', 'reactivate', 'ACTIVE'],
  ['BUDGET_EXHAUSTED', 'pause', 'PAUSED'],
  ['BUDGET_EXHAUSTED', 'end', 'ENDED'],
  ['ENDED', 'close', 'CLOSED'],
];

const ILLEGAL: readonly (readonly [CampaignStatus, CampaignTrigger])[] = [
  ['DRAFT', 'approve'],
  ['DRAFT', 'pause'],
  ['DRAFT', 'activate'],
  ['PENDING_APPROVAL', 'submit'],
  ['PENDING_APPROVAL', 'pause'],
  ['PENDING_APPROVAL', 'activate'],
  ['APPROVED', 'submit'],
  ['APPROVED', 'pause'],
  ['REJECTED', 'approve'],
  ['REJECTED', 'submit'],
  ['ACTIVE', 'submit'],
  ['ACTIVE', 'close'],
  ['CLOSED', 'resume'],
  ['CLOSED', 'edit'],
  ['ENDED', 'pause'],
];

function nextStatus(from: CampaignStatus, trigger: CampaignTrigger): CampaignStatus {
  const targets = CAMPAIGN_TRANSITIONS[from]?.[trigger];
  if (!targets || targets.length === 0) {
    throw new InvalidTransitionError(from, trigger);
  }
  if (targets.length > 1) {
    throw new InvalidTransitionError(from, trigger);
  }
  return targets[0]!;
}

describe('campaign state table (spec, verbatim)', () => {
  it('every legal edge lands in its target', () => {
    for (const [from, trigger, to] of LEGAL) {
      expect(nextStatus(from, trigger), `${from} --${trigger}--> ${to}`).toBe(to);
    }
  });

  it('every unlisted (state, trigger) pair is refused with INVALID_TRANSITION', () => {
    for (const [from, trigger] of ILLEGAL) {
      expect(() => nextStatus(from, trigger), `${from} -x- ${trigger}`).toThrow(InvalidTransitionError);
    }
  });

  it('resume alone carries two targets and needs the budget decision', () => {
    expect(CAMPAIGN_TRANSITIONS.PAUSED.resume).toEqual(['ACTIVE', 'BUDGET_EXHAUSTED']);
    expect(() => nextStatus('PAUSED', 'resume')).toThrow(InvalidTransitionError);
  });
});

describe('conflict-check (the overlap warning)', () => {
  const base: CampaignSummary = {
    campaignId: 'c-other',
    name: 'Other',
    status: 'ACTIVE',
    scope: {},
    startsOn: '2026-11-01',
    endsOn: '2026-12-31',
  };

  it('warns when period and scope both overlap', () => {
    const overlaps = findOverlaps(
      { campaignId: 'c-mine', scope: {}, startsOn: '2026-12-01', endsOn: '2027-01-31' },
      [base],
    );
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.campaign_id).toBe('c-other');
  });

  it('stays silent when periods are disjoint', () => {
    expect(findOverlaps({ campaignId: 'c-mine', scope: {}, startsOn: '2027-02-01', endsOn: '2027-03-01' }, [base])).toEqual([]);
  });

  it('stays silent when scopes are disjoint (channels)', () => {
    const overlaps = findOverlaps(
      { campaignId: 'c-mine', scope: { channels: ['HEC'] }, startsOn: '2026-12-01', endsOn: '2027-01-31' },
      [{ ...base, scope: { channels: ['CG'] } }],
    );
    expect(overlaps).toEqual([]);
  });

  it('treats an unspecified scope as unrestricted (empty = all)', () => {
    const overlaps = findOverlaps(
      { campaignId: 'c-mine', scope: { channels: ['HEC'] }, startsOn: '2026-12-01', endsOn: '2027-01-31' },
      [base],
    );
    expect(overlaps).toHaveLength(1);
  });

  it('never reports the candidate against itself', () => {
    expect(findOverlaps({ campaignId: 'c-other', scope: {}, startsOn: '2026-11-01', endsOn: '2026-12-31' }, [base])).toEqual([]);
  });
});
