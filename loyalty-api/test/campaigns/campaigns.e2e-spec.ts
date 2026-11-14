import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { asEnvelope, bootApi, E2EApp } from '../support/e2e-app';
import { seededState, SeededState } from '../support/seeded-state';
import { CampaignsService } from '../../src/modules/campaigns/campaigns.service';

/**
 * Campaigns routes e2e (plan 03-01, api.md section 7): create, list, get
 * with overlaps, draft-as-new-version with NOT_EDITABLE, submit through
 * maker-checker (self-approval forbidden; the checker approves and the
 * campaign lands APPROVED; reject lands REJECTED and re-drafting returns
 * the campaign to DRAFT with a new version), pause/resume with
 * INVALID_TRANSITION outside the state table, and the over-budget queue
 * read.
 */

const TIMEOUT = 60000;

function campaignBody(name: string): Record<string, unknown> {
  return {
    name,
    period: { starts_on: '2026-12-01', ends_on: '2027-01-31' },
    scope: { channels: ['GT'], outlet_types: [], territories: [], distributors: [] },
    rules: [
      { kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 },
      { kind: 'CAP', window: 'MONTH', maxPoints: 2000 },
    ],
    stacking: false,
    budget: 500000,
    grace_days: 7,
  };
}

describe('campaigns routes (e2e, compose database)', () => {
  let ctx: E2EApp;
  let seed: SeededState;
  let adminAToken: string;
  let makerAToken: string;
  let checkerAToken: string;
  let campaignId: string;
  let approvalId = '';

  beforeAll(async () => {
    ctx = await bootApi();
    seed = await seededState(ctx);
    adminAToken = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.adminId, roles: ['SUPER_ADMIN'] });
    makerAToken = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.makerId, roles: ['TM_MAKER'] });
    checkerAToken = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.checkerId, roles: ['TM_CHECKER'] });
  }, TIMEOUT);

  afterAll(async () => {
    await ctx.close();
  }, TIMEOUT);

  it('a TM Maker creates a campaign: 201, version 1, DRAFT', async () => {
    const response = await request(ctx.http)
      .post('/v1/campaigns')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send(campaignBody('Tet 2027 stacking'));
    expect(response.status).toBe(201);
    expect(response.body.campaign_id).toBeTruthy();
    expect(response.body.version).toBe(1);
    expect(response.body.status).toBe('DRAFT');
    campaignId = response.body.campaign_id;
  }, TIMEOUT);

  it('a body with an unknown rule kind is RULE_INVALID', async () => {
    const bad = campaignBody('bad');
    (bad.rules as Record<string, unknown>[]).push({ kind: 'MYSTERY', points: 1 });
    const response = await request(ctx.http)
      .post('/v1/campaigns')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send(bad);
    expect(response.status).toBe(422);
    expect(asEnvelope(response.body).code).toBe('RULE_INVALID');
  }, TIMEOUT);

  it('the list filters by status and the one view carries versions and overlaps', async () => {
    const list = await request(ctx.http)
      .get('/v1/campaigns?status=DRAFT')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.items)).toBe(true);
    for (const item of list.body.items) {
      expect(item.status).toBe('DRAFT');
    }

    const one = await request(ctx.http)
      .get(`/v1/campaigns/${campaignId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(one.status).toBe(200);
    expect(one.body.versions).toHaveLength(1);
    // Overlaps may name campaigns from earlier runs on the shared seeded
    // tenant; the candidate never overlaps itself.
    expect(Array.isArray(one.body.overlaps)).toBe(true);
    expect(one.body.overlaps.some((o: { campaign_id: string }) => o.campaign_id === campaignId)).toBe(false);
  }, TIMEOUT);

  it('a DRAFT campaign accepts a new draft version (version 2)', async () => {
    const response = await request(ctx.http)
      .put(`/v1/campaigns/${campaignId}/draft`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send(campaignBody('Tet 2027 stacking v2'));
    expect(response.status).toBe(200);
    expect(response.body.version).toBe(2);
    expect(response.body.status).toBe('DRAFT');
  }, TIMEOUT);

  it('submit moves the campaign to PENDING_APPROVAL with an approval_id', async () => {
    const response = await request(ctx.http)
      .post(`/v1/campaigns/${campaignId}/submit`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ version: 2 });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('PENDING_APPROVAL');
    expect(response.body.approval_id).toBeTruthy();
    approvalId = response.body.approval_id;
  }, TIMEOUT);

  it('an unlisted transition (pause from PENDING_APPROVAL) is INVALID_TRANSITION', async () => {
    const response = await request(ctx.http)
      .post(`/v1/campaigns/${campaignId}/pause`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({ reason: 'not yet' });
    expect(response.status).toBe(409);
    expect(asEnvelope(response.body).code).toBe('INVALID_TRANSITION');
  }, TIMEOUT);

  it('the maker-cum-checker cannot approve their own submission (SELF_APPROVAL_FORBIDDEN, 403)', async () => {
    // The admin created and submitted as the maker; a SUPER_ADMIN passes
    // the checker gate, so the self-approval rule is what fires.
    const response = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({});
    expect(response.status).toBe(403);
    expect(asEnvelope(response.body).code).toBe('SELF_APPROVAL_FORBIDDEN');
  }, TIMEOUT);

  it('a non-checker approver is ROLE_REQUIRED', async () => {
    const response = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${makerAToken}`)
      .send({});
    expect(response.status).toBe(403);
    expect(asEnvelope(response.body).code).toBe('ROLE_REQUIRED');
  }, TIMEOUT);

  it('the checker approves: the campaign lands APPROVED with live_version set', async () => {
    const response = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({});
    if (response.status !== 201) {
      console.log('APPROVE-DEBUG', response.status, JSON.stringify(response.body).slice(0, 300));
    }
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('APPROVED');
    const one = await request(ctx.http)
      .get(`/v1/campaigns/${campaignId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(one.body.campaign.status).toBe('APPROVED');
    expect(one.body.campaign.live_version).toBe(2);
  }, TIMEOUT);

  it('a non-DRAFT campaign refuses a draft edit with NOT_EDITABLE', async () => {
    const response = await request(ctx.http)
      .put(`/v1/campaigns/${campaignId}/draft`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send(campaignBody('v3'));
    expect(response.status).toBe(409);
    expect(asEnvelope(response.body).code).toBe('NOT_EDITABLE');
  }, TIMEOUT);

  it('pause from APPROVED is refused (the state table: only ACTIVE and BUDGET_EXHAUSTED pause); after the scheduler activation the happy path runs', async () => {
    const refused = await request(ctx.http)
      .post(`/v1/campaigns/${campaignId}/pause`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({ reason: 'too early' });
    expect(refused.status).toBe(409);
    expect(asEnvelope(refused.body).code).toBe('INVALID_TRANSITION');

    // The scheduler owns APPROVED -> ACTIVE (phase 5 cron); the internal
    // trigger stands in for it here so the HTTP pause/resume happy path is
    // exercised end to end.
    const campaigns = ctx.app.get(CampaignsService);
    const activated = await campaigns.applyInternalTrigger(seed.A.tenantId, campaignId, 'activate');
    expect(activated).toBe('ACTIVE');

    const pause = await request(ctx.http)
      .post(`/v1/campaigns/${campaignId}/pause`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({ reason: 'trade marketing review' });
    expect(pause.status).toBe(200);
    expect(pause.body.status).toBe('PAUSED');

    const resume = await request(ctx.http)
      .post(`/v1/campaigns/${campaignId}/resume`)
      .set('Authorization', `Bearer ${checkerAToken}`);
    expect(resume.status).toBe(200);
    expect(resume.body.status).toBe('ACTIVE');
  }, TIMEOUT);

  it('a rejected campaign returns to DRAFT with a new version on edit', async () => {
    const second = await request(ctx.http)
      .post('/v1/campaigns')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send(campaignBody('To be rejected'));
    const secondId = second.body.campaign_id;
    const submit = await request(ctx.http)
      .post(`/v1/campaigns/${secondId}/submit`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({});
    const reject = await request(ctx.http)
      .post(`/v1/approvals/${submit.body.approval_id}/reject`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({ reason: 'budget too large for the quarter' });
    expect(reject.status).toBe(201);
    expect(reject.body.status).toBe('REJECTED');

    const one = await request(ctx.http)
      .get(`/v1/campaigns/${secondId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(one.body.campaign.status).toBe('REJECTED');

    const redraft = await request(ctx.http)
      .put(`/v1/campaigns/${secondId}/draft`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send(campaignBody('To be rejected v2'));
    expect(redraft.status).toBe(200);
    expect(redraft.body.version).toBe(2);
    const after = await request(ctx.http)
      .get(`/v1/campaigns/${secondId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(after.body.campaign.status).toBe('DRAFT');
  }, TIMEOUT);

  it('the over-budget queue reads empty for a campaign with no cuts', async () => {
    const response = await request(ctx.http)
      .get(`/v1/campaigns/${campaignId}/over-budget`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
    expect(response.body.total_points).toBe(0);
  }, TIMEOUT);
});
