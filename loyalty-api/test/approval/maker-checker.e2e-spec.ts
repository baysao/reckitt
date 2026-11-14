import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { asEnvelope, auditCount, bootApi, E2EApp, uniqueRun } from '../support/e2e-app';
import { seededState, SeededState } from '../support/seeded-state';

/**
 * The maker-checker flow on tenant settings (plan 01-04 Task 3; api.md
 * section 13 PUT /v1/settings, section 7 approvals). Everything runs
 * through the real HTTP surface over the seeded two-tenant database:
 *
 *   maker submits PUT /v1/settings  -> approval_id, nothing lands
 *   the maker refuses to approve    -> 403 SELF_APPROVAL_FORBIDDEN
 *   a different checker approves    -> settings land, version bumped,
 *                                      audit rows written
 *   reject requires a reason        -> 422 REASON_REQUIRED
 *
 * The maker of a settings change is always a SUPER_ADMIN (the route's
 * role guard), which is also a checker role, so the maker's own approve
 * attempt passes the role gate and hits the self-approval refusal in the
 * transition core before any write; the approval table's CHECK would
 * refuse it again. The cross-tenant case closes the suite: tenant A's
 * checker cannot even see tenant B's approval (row level security hides
 * it, so the envelope is 404 NOT_FOUND).
 */

const TIMEOUT = 30000;

describe('maker-checker on settings (e2e, compose database)', () => {
  let ctx: E2EApp;
  let seed: SeededState;
  let adminAToken: string;
  let makerAToken: string;
  let checkerAToken: string;
  let adminBToken: string;
  let checkerBToken: string;

  beforeAll(async () => {
    ctx = await bootApi();
    seed = await seededState(ctx);
    adminAToken = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.adminId, roles: ['SUPER_ADMIN'] });
    makerAToken = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.makerId, roles: ['TM_MAKER'] });
    checkerAToken = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.checkerId, roles: ['TM_CHECKER'] });
    adminBToken = await ctx.staffToken({ tenantId: seed.B.tenantId, staffUserId: seed.B.adminId, roles: ['SUPER_ADMIN'] });
    checkerBToken = await ctx.staffToken({ tenantId: seed.B.tenantId, staffUserId: seed.B.checkerId, roles: ['TM_CHECKER'] });
  }, TIMEOUT);

  afterAll(async () => {
    await ctx.close();
  }, TIMEOUT);

  it('the maker submits PUT /v1/settings and receives an approval_id', async () => {
    const current = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${adminAToken}`);
    const response = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ limits: { daily_redemption_limit: (current.body.limits.daily_redemption_limit as number) + 1 } });
    expect(response.status).toBe(200);
    expect(typeof asEnvelope(response.body).code).toBe('undefined');
    expect(typeof response.body.approval_id).toBe('string');
    expect(response.body.approval_id).not.toBe('');
  }, TIMEOUT);

  it('until approval nothing lands: settings_version and the value are unchanged', async () => {
    const before = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    expect(before.status).toBe(200);
    const versionBefore = before.body.settings_version as number;
    const valueBefore = before.body.limits.daily_redemption_limit as number;

    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ limits: { daily_redemption_limit: valueBefore + 1 } });
    expect(submitted.status).toBe(200);
    const approvalId = submitted.body.approval_id as string;

    const after = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    expect(after.body.settings_version).toBe(versionBefore);
    expect(after.body.limits.daily_redemption_limit).toBe(valueBefore);
    expect(after.body.limits.daily_redemption_limit).not.toBe(valueBefore + 1);

    // The approval sits in PENDING, visible to the tenant's staff. The
    // list endpoint returns a bare array, not a page envelope.
    const list = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${checkerAToken}`);
    expect(list.status).toBe(200);
    const row = (list.body as { approval_id: string; status: string }[]).find((entry) => entry.approval_id === approvalId);
    expect(row?.status).toBe('PENDING');
  }, TIMEOUT);

  it('the maker cannot approve their own change (SELF_APPROVAL_FORBIDDEN, before any write)', async () => {
    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ limits: { daily_redemption_limit: 4 } });
    const approvalId = submitted.body.approval_id as string;

    const response = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(response.status).toBe(403);
    expect(asEnvelope(response.body).code).toBe('SELF_APPROVAL_FORBIDDEN');

    // Refused before any write: the approval is still PENDING and nothing landed.
    const list = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${adminAToken}`);
    const row = (list.body as { approval_id: string; status: string }[]).find((entry) => entry.approval_id === approvalId);
    expect(row?.status).toBe('PENDING');
  }, TIMEOUT);

  it('a TM_MAKER token is refused the approve route outright (ROLE_REQUIRED)', async () => {
    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ limits: { daily_redemption_limit: 4 } });
    const approvalId = submitted.body.approval_id as string;

    const response = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${makerAToken}`);
    expect(response.status).toBe(403);
    expect(asEnvelope(response.body).code).toBe('ROLE_REQUIRED');
  }, TIMEOUT);

  it('a different checker approves and the change lands with settings_version bumped', async () => {
    const before = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    const versionBefore = before.body.settings_version as number;
    const valueBefore = before.body.limits.daily_redemption_limit as number;
    const target = valueBefore + 1;

    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ limits: { daily_redemption_limit: target } });
    expect(submitted.status).toBe(200);
    const approvalId = submitted.body.approval_id as string;

    const approved = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${checkerAToken}`);
    // Nest's default status for a POST handler without @HttpCode is 201.
    expect(approved.status).toBe(201);
    expect(approved.body).toMatchObject({ approval_id: approvalId, status: 'APPROVED' });

    const after = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    expect(after.body.limits.daily_redemption_limit).toBe(target);
    expect(after.body.settings_version).toBe(versionBefore + 1);

    // The approval row decided, and the machine wrote its audit rows.
    const list = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${checkerAToken}`);
    const row = (list.body as { approval_id: string; status: string; reason: string | null }[]).find((entry) => entry.approval_id === approvalId);
    expect(row?.status).toBe('APPROVED');
    expect(row?.reason).toBeNull();
    expect(await auditCount(ctx, seed.A.tenantId, 'PROPOSE')).toBeGreaterThan(0);
    expect(await auditCount(ctx, seed.A.tenantId, 'APPROVE')).toBeGreaterThan(0);

    // A decided approval cannot be decided again.
    const again = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${checkerAToken}`);
    expect(again.status).toBe(409);
    expect(asEnvelope(again.body).code).toBe('INVALID_TRANSITION');
  }, TIMEOUT);

  it('reject requires a reason (REASON_REQUIRED) and a rejected change never lands', async () => {
    const before = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    const versionBefore = before.body.settings_version as number;
    const valueBefore = before.body.limits.daily_redemption_limit as number;

    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ limits: { daily_redemption_limit: valueBefore + 1 } });
    const approvalId = submitted.body.approval_id as string;

    const noReason = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/reject`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({});
    expect(noReason.status).toBe(422);
    expect(asEnvelope(noReason.body).code).toBe('REASON_REQUIRED');

    const blankReason = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/reject`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({ reason: '   ' });
    expect(blankReason.status).toBe(422);
    expect(asEnvelope(blankReason.body).code).toBe('REASON_REQUIRED');

    const rejected = await request(ctx.http)
      .post(`/v1/approvals/${approvalId}/reject`)
      .set('Authorization', `Bearer ${checkerAToken}`)
      .send({ reason: 'not this week' });
    expect(rejected.status).toBe(201);
    expect(rejected.body).toMatchObject({ approval_id: approvalId, status: 'REJECTED' });

    const after = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    expect(after.body.limits.daily_redemption_limit).toBe(valueBefore);
    expect(after.body.settings_version).toBe(versionBefore);
    expect(after.body.limits.daily_redemption_limit).not.toBe(valueBefore + 1);

    const list = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${checkerAToken}`);
    const row = (list.body as { approval_id: string; status: string; reason: string | null }[]).find((entry) => entry.approval_id === approvalId);
    expect(row?.status).toBe('REJECTED');
    expect(row?.reason).toBe('not this week');
  }, TIMEOUT);

  it('tenant A cannot decide tenant B approval, and B flow works independently', async () => {
    const beforeB = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerBToken}`);
    const targetB = (beforeB.body.limits.daily_redemption_limit as number) + 1;
    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({ limits: { daily_redemption_limit: targetB } });
    expect(submitted.status).toBe(200);
    const approvalB = submitted.body.approval_id as string;

    // A's checker: the approval row is in another tenant, so row level
    // security hides it and the envelope is 404 NOT_FOUND, never 403.
    const crossTenant = await request(ctx.http)
      .post(`/v1/approvals/${approvalB}/approve`)
      .set('Authorization', `Bearer ${checkerAToken}`);
    expect(crossTenant.status).toBe(404);
    expect(asEnvelope(crossTenant.body).code).toBe('NOT_FOUND');

    const listA = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${checkerAToken}`);
    expect((listA.body as { approval_id: string }[]).some((entry) => entry.approval_id === approvalB)).toBe(false);

    // B's own checker approves; B's settings move, A's do not.
    const beforeA = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    const approvedB = await request(ctx.http)
      .post(`/v1/approvals/${approvalB}/approve`)
      .set('Authorization', `Bearer ${checkerBToken}`);
    expect(approvedB.status).toBe(201);
    expect(approvedB.body).toMatchObject({ approval_id: approvalB, status: 'APPROVED' });

    const afterB = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerBToken}`);
    expect(afterB.body.limits.daily_redemption_limit).toBe(targetB);
    const afterA = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${checkerAToken}`);
    expect(afterA.body.limits.daily_redemption_limit).toBe(beforeA.body.limits.daily_redemption_limit);
  }, TIMEOUT);

  it('an unknown approval id is NOT_FOUND, not a guess', async () => {
    const response = await request(ctx.http)
      .post(`/v1/approvals/${crypto.randomUUID()}/approve`)
      .set('Authorization', `Bearer ${checkerAToken}`);
    expect(response.status).toBe(404);
    expect(asEnvelope(response.body).code).toBe('NOT_FOUND');
  }, TIMEOUT);
});
