import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { withTenantTransaction, MissingTenantError, withTenantTransactionOn } from '../../src/common/tenancy/tenant-context';
import { asEnvelope, bootApi, E2EApp, insertKnownCodeChallenge, membershipByPhone, uniquePhone, uniqueRun } from '../support/e2e-app';
import { seededState, SeededState } from '../support/seeded-state';

/**
 * Isolation suite for the tenancy and identity controllers (plan 01-04
 * Task 3, api.md sections 2, 13 and 15), against the seeded two-tenant
 * compose database. Tenants A (Mia Beauty) and B (Care Compass) come from
 * scripts/seed.ts via test/global-setup.ts; a second shop is imported
 * into tenant B through the API so two distinct shop identities exist.
 *
 * The isolation rule under test: a tenant A token never reads or writes
 * tenant B rows (404 NOT_FOUND, MEMBERSHIP_NOT_FOUND, or the other
 * tenant's rows absent from a list, whichever the envelope defines), and
 * the platform routes refuse tenant-scoped tokens outright. The final
 * describe block covers the fail-closed case directly: a transaction
 * opened through the kernel with no app.tenant_id set sees ZERO rows in
 * every tenant table, because the FORCE row level security policy is
 * `tenant_id = current_tenant()` and current_tenant() is null.
 *
 * Envelope notes (measured against src/modules/shared/api-boundary.ts):
 * named errors map to their api.md code; guard rejections (401/403
 * UnauthorizedException) carry no domain code and surface as
 * { code: 'VALIDATION' } with their HTTP status; service 404s are the
 * NOT_FOUND envelope. Fixture mutations (a second shop, a new tenant,
 * unique emails) use per-run unique keys so re-runs converge.
 */

const TIMEOUT = 30000;

describe('tenancy and identity isolation (e2e, compose database)', () => {
  let ctx: E2EApp;
  let seed: SeededState;
  let adminA: string;
  let makerA: string;
  let checkerA: string;
  let adminB: string;
  let checkerB: string;
  let operator: string;
  let shop1: string;
  let shop2: string;
  let shop2Phone: string;
  let shop2Membership: { membership_id: string; shop_identity_id: string; status: string };
  let approvalB: string;

  beforeAll(async () => {
    ctx = await bootApi();
    seed = await seededState(ctx);
    adminA = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.adminId, roles: ['SUPER_ADMIN'] });
    makerA = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.makerId, roles: ['TM_MAKER'] });
    checkerA = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.checkerId, roles: ['TM_CHECKER'] });
    adminB = await ctx.staffToken({ tenantId: seed.B.tenantId, staffUserId: seed.B.adminId, roles: ['SUPER_ADMIN'] });
    checkerB = await ctx.staffToken({ tenantId: seed.B.tenantId, staffUserId: seed.B.checkerId, roles: ['TM_CHECKER'] });
    operator = await ctx.operatorToken('e2e-operator');

    // A second shop identity, imported into tenant B through the API: the
    // isolation suite needs two identities, not just two tenants.
    shop2Phone = uniquePhone();
    const imported = await request(ctx.http)
      .post('/v1/shops/imports')
      .set('Authorization', `Bearer ${adminB}`)
      .attach('file', Buffer.from(`shop_name,phone,channel,outlet_type\nE2E Shop Two,${shop2Phone},GT,SHOP\n`, 'utf8'), { filename: 'e2e-shops.csv', contentType: 'text/csv' });
    expect(imported.status).toBe(202);
    shop2Membership = (await membershipByPhone(ctx, seed.B.tenantId, shop2Phone)) as { membership_id: string; shop_identity_id: string; status: string };
    expect(shop2Membership.status).toBe('ACTIVE');
    shop2 = await ctx.shopToken({ tenantId: seed.B.tenantId, shopIdentityId: shop2Membership.shop_identity_id, membershipId: shop2Membership.membership_id });
    shop1 = await ctx.shopToken({ tenantId: seed.A.tenantId, shopIdentityId: seed.A.shopIdentityId, membershipId: seed.A.membershipId });

    // A PENDING settings approval in tenant B, for the cross-tenant refusal cases.
    const beforeB = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${adminB}`);
    const submitted = await request(ctx.http)
      .put('/v1/settings')
      .set('Authorization', `Bearer ${adminB}`)
      .send({ limits: { daily_redemption_limit: (beforeB.body.limits.daily_redemption_limit as number) + 1 } });
    expect(submitted.status).toBe(200);
    approvalB = submitted.body.approval_id as string;
  }, 60000);

  afterAll(async () => {
    await ctx.close();
  }, TIMEOUT);

  describe('tenancy: settings (api.md section 13)', () => {
    it('tenant A reads its own settings row, never tenant B branding', async () => {
      const response = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${adminA}`);
      expect(response.status).toBe(200);
      expect(response.body.branding.accent).toBe(seed.A.accent);
      expect(response.body.branding.accent).not.toBe(seed.B.accent);
      expect(response.body.settings_version).toBeGreaterThanOrEqual(1);
      expect(typeof response.body.limits.daily_redemption_limit).toBe('number');
    }, TIMEOUT);

    it('the same route serves tenant B its own row (the token is the tenant bind)', async () => {
      const response = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${adminB}`);
      expect(response.status).toBe(200);
      expect(response.body.branding.accent).toBe(seed.B.accent);
    }, TIMEOUT);

    it('a shop token is refused the staff settings surface', async () => {
      const response = await request(ctx.http).get('/v1/settings').set('Authorization', `Bearer ${shop1}`);
      expect(response.status).toBe(401);
      expect(asEnvelope(response.body).code).toBe('VALIDATION');
    }, TIMEOUT);

    it('a TM_MAKER cannot write settings (ROLE_REQUIRED)', async () => {
      const response = await request(ctx.http)
        .put('/v1/settings')
        .set('Authorization', `Bearer ${makerA}`)
        .send({ limits: { daily_redemption_limit: 3 } });
      expect(response.status).toBe(403);
      expect(asEnvelope(response.body).code).toBe('ROLE_REQUIRED');
    }, TIMEOUT);

    it('an empty PUT body is a 400 VALIDATION envelope', async () => {
      const response = await request(ctx.http).put('/v1/settings').set('Authorization', `Bearer ${adminA}`).send({});
      expect(response.status).toBe(400);
      expect(asEnvelope(response.body).code).toBe('VALIDATION');
    }, TIMEOUT);

    it('an accent failing the contrast gate is ACCENT_CONTRAST_FAILED with the failing pairs', async () => {
      const response = await request(ctx.http)
        .put('/v1/settings')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ branding: { accent: '#f2a7c3' } });
      expect(response.status).toBe(422);
      const envelope = asEnvelope(response.body);
      expect(envelope.code).toBe('ACCENT_CONTRAST_FAILED');
      expect(envelope.details?.length).toBeGreaterThan(0);
    }, TIMEOUT);

    it('POST /v1/settings/branding/check reports the three pairs and the derived ladder', async () => {
      const response = await request(ctx.http)
        .post('/v1/settings/branding/check')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ accent: seed.A.accent });
      // Nest's default status for a POST handler without @HttpCode is 201.
      expect(response.status).toBe(201);
      expect(response.body.pairs[0].name).toBe('WHITE_ON_ACCENT');
      expect(response.body.pairs.every((pair: { pass: boolean }) => pair.pass)).toBe(true);
      expect(typeof response.body.derived.hover).toBe('string');
    }, TIMEOUT);
  });

  describe('tenancy: the platform console (api.md section 15)', () => {
    it('tenant-scoped staff tokens are refused every platform route, reads and writes', async () => {
      const read = await request(ctx.http).get('/v1/platform/tenants').set('Authorization', `Bearer ${adminA}`);
      expect(read.status).toBe(401);
      expect(asEnvelope(read.body).code).toBe('VALIDATION');
      const write = await request(ctx.http)
        .post('/v1/platform/tenants')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ name: 'Nope', code: `nope-${uniqueRun()}`, accent: '#b8336a', admin_email: 'nope@e2e.example' });
      expect(write.status).toBe(401);
      expect(asEnvelope(write.body).code).toBe('VALIDATION');
    }, TIMEOUT);

    it('the operator sees both seeded tenants', async () => {
      const response = await request(ctx.http).get('/v1/platform/tenants').set('Authorization', `Bearer ${operator}`);
      expect(response.status).toBe(200);
      const codes = (response.body as { code: string }[]).map((tenant) => tenant.code);
      expect(codes).toContain(seed.A.code);
      expect(codes).toContain(seed.B.code);
    }, TIMEOUT);

    it('POST /v1/platform/tenants creates a tenant; the same code is CODE_EXISTS', async () => {
      const command = { name: `E2E Tenant ${uniqueRun()}`, code: `e2e-${uniqueRun().toLowerCase()}`, accent: '#b8336a', admin_email: `admin-${uniqueRun()}@e2e.example` };
      const created = await request(ctx.http).post('/v1/platform/tenants').set('Authorization', `Bearer ${operator}`).send(command);
      expect(created.status).toBe(201);
      expect(typeof created.body.tenant_id).toBe('string');

      const duplicate = await request(ctx.http).post('/v1/platform/tenants').set('Authorization', `Bearer ${operator}`).send(command);
      expect(duplicate.status).toBe(409);
      expect(asEnvelope(duplicate.body).code).toBe('CODE_EXISTS');
    }, TIMEOUT);

    it('PATCH /v1/platform/tenants/{id}: status lands, unknown id is NOT_FOUND, bad status is RULE_INVALID', async () => {
      const created = await request(ctx.http)
        .post('/v1/platform/tenants')
        .set('Authorization', `Bearer ${operator}`)
        .send({ name: 'E2E Patch', code: `e2e-${uniqueRun().toLowerCase()}`, accent: '#155e75', admin_email: `patch-${uniqueRun()}@e2e.example` });
      const tenantId = created.body.tenant_id as string;

      const patched = await request(ctx.http)
        .patch(`/v1/platform/tenants/${tenantId}`)
        .set('Authorization', `Bearer ${operator}`)
        .send({ status: 'ACTIVE' });
      expect(patched.status).toBe(200);
      expect(patched.body.status).toBe('ACTIVE');

      const bad = await request(ctx.http)
        .patch(`/v1/platform/tenants/${tenantId}`)
        .set('Authorization', `Bearer ${operator}`)
        .send({ status: 'NOT_A_STATUS' });
      expect(bad.status).toBe(422);
      expect(asEnvelope(bad.body).code).toBe('RULE_INVALID');

      const unknown = await request(ctx.http)
        .patch(`/v1/platform/tenants/${crypto.randomUUID()}`)
        .set('Authorization', `Bearer ${operator}`)
        .send({ status: 'ACTIVE' });
      expect(unknown.status).toBe(404);
      expect(asEnvelope(unknown.body).code).toBe('NOT_FOUND');
    }, TIMEOUT);

    it('distributor accounts are created and linked through the console', async () => {
      const created = await request(ctx.http)
        .post('/v1/platform/distributor-accounts')
        .set('Authorization', `Bearer ${operator}`)
        .send({ name: `E2E Distributor ${uniqueRun()}`, sftp: false, api: true });
      expect(created.status).toBe(201);
      expect(typeof created.body.client_secret).toBe('string');
      const accountId = created.body.distributor_account_id as string;

      const list = await request(ctx.http).get('/v1/platform/distributor-accounts').set('Authorization', `Bearer ${operator}`);
      expect(list.status).toBe(200);
      expect((list.body as { distributor_account_id: string }[]).some((entry) => entry.distributor_account_id === accountId)).toBe(true);

      const newTenant = await request(ctx.http)
        .post('/v1/platform/tenants')
        .set('Authorization', `Bearer ${operator}`)
        .send({ name: 'E2E Link', code: `e2e-${uniqueRun().toLowerCase()}`, accent: '#b8336a', admin_email: `link-${uniqueRun()}@e2e.example` });
      const tenantId = newTenant.body.tenant_id as string;

      const linked = await request(ctx.http)
        .post(`/v1/platform/distributor-accounts/${accountId}/link`)
        .set('Authorization', `Bearer ${operator}`)
        .send({ tenant_id: tenantId, distributor_code: 'E2E-D1' });
      expect(linked.status).toBe(201);
      const distributorId = linked.body.distributor_id as string;

      const linkedAgain = await request(ctx.http)
        .post(`/v1/platform/distributor-accounts/${accountId}/link`)
        .set('Authorization', `Bearer ${operator}`)
        .send({ tenant_id: tenantId, distributor_code: 'E2E-D1' });
      expect(linkedAgain.body.distributor_id).toBe(distributorId);
    }, TIMEOUT);

    it('GET /v1/platform/audit filters by tenant and shows the tenant.create row', async () => {
      const created = await request(ctx.http)
        .post('/v1/platform/tenants')
        .set('Authorization', `Bearer ${operator}`)
        .send({ name: 'E2E Audited', code: `e2e-${uniqueRun().toLowerCase()}`, accent: '#b8336a', admin_email: `audit-${uniqueRun()}@e2e.example` });
      const tenantId = created.body.tenant_id as string;

      const response = await request(ctx.http)
        .get(`/v1/platform/audit?tenant_id=${tenantId}`)
        .set('Authorization', `Bearer ${operator}`);
      expect(response.status).toBe(200);
      const items = response.body.items as { action: string; tenant_ids: string[] }[];
      expect(items.length).toBeGreaterThan(0);
      expect(items.some((entry) => entry.action === 'tenant.create')).toBe(true);
      expect(items.every((entry) => entry.tenant_ids.includes(tenantId))).toBe(true);
    }, TIMEOUT);
  });

  describe('identity: sessions and the shop surface (api.md section 2)', () => {
    it('POST /v1/auth/otp/request returns the contract shape and refuses a bad channel', async () => {
      const ok = await request(ctx.http)
        .post('/v1/auth/otp/request')
        .send({ phone: uniquePhone(), channel: 'SMS', device_id: `e2e-${uniqueRun()}` });
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ expires_in: 300, length: 6 });
      expect(typeof ok.body.request_id).toBe('string');

      const badChannel = await request(ctx.http)
        .post('/v1/auth/otp/request')
        .send({ phone: uniquePhone(), channel: 'EMAIL', device_id: 'e2e' });
      expect(badChannel.status).toBe(400);
      expect(asEnvelope(badChannel.body).code).toBe('VALIDATION');
    }, TIMEOUT);

    it('GET /v1/me/memberships lists the shop own brands only, never another identity rows', async () => {
      const response = await request(ctx.http).get('/v1/me/memberships').set('Authorization', `Bearer ${shop1}`);
      expect(response.status).toBe(200);
      const items = response.body.items as { membership_id: string | null; brand_name: string }[];
      const ids = items.map((entry) => entry.membership_id);
      expect(ids).toContain(seed.A.membershipId);
      expect(ids).toContain(seed.B.membershipId);
      expect(ids).not.toContain(shop2Membership.membership_id);
      // The list is exactly this identity memberships: two brands, both owned.
      expect(items.length).toBe(2);
    }, TIMEOUT);

    it('session/switch refuses another identity membership (MEMBERSHIP_NOT_FOUND) and grants own brands', async () => {
      const foreign = await request(ctx.http)
        .post('/v1/session/switch')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ membership_id: shop2Membership.membership_id });
      expect(foreign.status).toBe(404);
      expect(asEnvelope(foreign.body).code).toBe('MEMBERSHIP_NOT_FOUND');

      const own = await request(ctx.http)
        .post('/v1/session/switch')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ membership_id: seed.A.membershipId });
      expect(own.status).toBe(200);
      expect(typeof own.body.access_token).toBe('string');

      const otherBrand = await request(ctx.http)
        .post('/v1/session/switch')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ membership_id: seed.B.membershipId });
      expect(otherBrand.status).toBe(200);
    }, TIMEOUT);

    it('staff session/switch is scoped to the tenants the staff user holds roles in', async () => {
      const foreign = await request(ctx.http)
        .post('/v1/session/switch')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ tenant_id: seed.B.tenantId });
      expect(foreign.status).toBe(404);
      expect(asEnvelope(foreign.body).code).toBe('MEMBERSHIP_NOT_FOUND');

      const own = await request(ctx.http)
        .post('/v1/session/switch')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ tenant_id: seed.A.tenantId });
      expect(own.status).toBe(200);
      expect(typeof own.body.access_token).toBe('string');
    }, TIMEOUT);

    it('GET /v1/me returns the token membership; a forged cross-identity membership is MEMBERSHIP_NOT_FOUND', async () => {
      const own = await request(ctx.http).get('/v1/me').set('Authorization', `Bearer ${shop1}`);
      expect(own.status).toBe(200);
      expect(own.body.identity.id).toBe(seed.A.shopIdentityId);
      expect(own.body.membership.membership_id).toBe(seed.A.membershipId);

      const forged = await ctx.shopToken({ tenantId: seed.A.tenantId, shopIdentityId: seed.A.shopIdentityId, membershipId: shop2Membership.membership_id });
      const response = await request(ctx.http).get('/v1/me').set('Authorization', `Bearer ${forged}`);
      expect(response.status).toBe(404);
      expect(asEnvelope(response.body).code).toBe('MEMBERSHIP_NOT_FOUND');
    }, TIMEOUT);

    it('PUT /v1/me/pin refuses a weak PIN before any write (PIN_WEAK)', async () => {
      const response = await request(ctx.http)
        .put('/v1/me/pin')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ new_pin: 'abc' });
      expect(response.status).toBe(400);
      expect(asEnvelope(response.body).code).toBe('PIN_WEAK');
    }, TIMEOUT);

    it('POST /v1/me/pin/reset refuses a challenge from another identity phone (OTP_INVALID)', async () => {
      // The challenge belongs to shop two; the caller is shop one.
      const foreignChallenge = await insertKnownCodeChallenge(ctx, { phone: shop2Phone, purpose: 'PIN_RESET', code: '123456' });
      const response = await request(ctx.http)
        .post('/v1/me/pin/reset')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ otp_request_id: foreignChallenge, code: '123456', new_pin: '654321' });
      expect(response.status).toBe(422);
      expect(asEnvelope(response.body).code).toBe('OTP_INVALID');
    }, TIMEOUT);

    it('PUT /v1/me/devices/{id} accepts the payload with 204 (device persistence is the migration 0008 seam)', async () => {
      const response = await request(ctx.http)
        .put('/v1/me/devices/device-e2e-1')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ push_token: 'token', biometric_enabled: false });
      expect(response.status).toBe(204);
    }, TIMEOUT);
  });

  describe('identity: linking (api.md section 2)', () => {
    it('self-register is ALREADY_LINKED for a shop that holds the brand', async () => {
      const response = await request(ctx.http)
        .post('/v1/link/self-register')
        .set('Authorization', `Bearer ${shop1}`)
        .send({ tenant_code: seed.A.code, store_name: 'Cua Hang Minh', address: 'Ha Noi' });
      expect(response.status).toBe(409);
      expect(asEnvelope(response.body).code).toBe('ALREADY_LINKED');
    }, TIMEOUT);

    it('self-register from tenant B shop against tenant A opens a PENDING request and converges', async () => {
      const first = await request(ctx.http)
        .post('/v1/link/self-register')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ tenant_code: seed.A.code, store_name: 'E2E Shop Two', address: 'Da Nang' });
      expect(first.status).toBe(200);
      expect(first.body.status).toBe('PENDING_REVIEW');
      expect(typeof first.body.link_request_id).toBe('string');

      const again = await request(ctx.http)
        .post('/v1/link/self-register')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ tenant_code: seed.A.code, store_name: 'E2E Shop Two' });
      expect(again.body.link_request_id).toBe(first.body.link_request_id);
    }, TIMEOUT);

    it('confirm refuses without consent (CONSENT_REQUIRED, before any lookup)', async () => {
      const pending = await request(ctx.http)
        .post('/v1/link/self-register')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ tenant_code: seed.A.code, store_name: 'E2E Shop Two' });
      const linkRequestId = pending.body.link_request_id as string;

      const response = await request(ctx.http)
        .post('/v1/link/confirm')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ link_request_id: linkRequestId, code: '123456', consent: false });
      expect(response.status).toBe(422);
      expect(asEnvelope(response.body).code).toBe('CONSENT_REQUIRED');
    }, TIMEOUT);

    it('confirm with another identity challenge is OTP_INVALID; own challenge lands the link', async () => {
      const pending = await request(ctx.http)
        .post('/v1/link/self-register')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ tenant_code: seed.A.code, store_name: 'E2E Shop Two' });
      const linkRequestId = pending.body.link_request_id as string;

      // A LINK challenge for shop ONE phone cannot confirm shop TWO link.
      const foreignChallenge = await insertKnownCodeChallenge(ctx, { phone: seed.phone, purpose: 'LINK', code: '123456' });
      const foreign = await request(ctx.http)
        .post('/v1/link/confirm')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ link_request_id: linkRequestId, code: '123456', consent: true });
      expect(foreign.status).toBe(422);
      expect(asEnvelope(foreign.body).code).toBe('OTP_INVALID');

      // The own challenge confirms; the membership goes ACTIVE with consent recorded.
      await insertKnownCodeChallenge(ctx, { phone: shop2Phone, purpose: 'LINK', code: '123456' });
      const confirmed = await request(ctx.http)
        .post('/v1/link/confirm')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ link_request_id: linkRequestId, code: '123456', consent: true });
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.membership_id).toBe(linkRequestId);

      const after = await membershipByPhone(ctx, seed.A.tenantId, shop2Phone);
      expect(after?.status).toBe('ACTIVE');

      const onceMore = await request(ctx.http)
        .post('/v1/link/confirm')
        .set('Authorization', `Bearer ${shop2}`)
        .send({ link_request_id: linkRequestId, code: '123456', consent: true });
      expect(onceMore.status).toBe(409);
      expect(asEnvelope(onceMore.body).code).toBe('ALREADY_LINKED');
    }, TIMEOUT);
  });

  describe('identity: staff users and approvals (api.md section 13)', () => {
    let userApprovalA: string;

    it('GET /v1/users shows tenant A staff only; tenant B staff never appear', async () => {
      const aList = await request(ctx.http).get('/v1/users').set('Authorization', `Bearer ${adminA}`);
      expect(aList.status).toBe(200);
      const aEmails = (aList.body as { email: string }[]).map((user) => user.email);
      expect(aEmails).toContain(`admin@${seed.A.code}.example`);
      expect(aEmails).not.toContain(`maker@${seed.B.code}.example`);

      const bList = await request(ctx.http).get('/v1/users').set('Authorization', `Bearer ${adminB}`);
      const bEmails = (bList.body as { email: string }[]).map((user) => user.email);
      expect(bEmails).toContain(`maker@${seed.B.code}.example`);
      expect(bEmails).not.toContain(`admin@${seed.A.code}.example`);
    }, TIMEOUT);

    it('POST /v1/users lands in the maker tenant only; the duplicate is EMAIL_EXISTS', async () => {
      const email = `support-${uniqueRun()}@e2e.example`;
      const created = await request(ctx.http)
        .post('/v1/users')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ email, name: 'E2E Support', roles: ['SUPPORT'] });
      expect(created.status).toBe(201);
      expect(created.body.email).toBe(email);

      const aList = await request(ctx.http).get('/v1/users').set('Authorization', `Bearer ${adminA}`);
      expect((aList.body as { email: string }[]).some((user) => user.email === email)).toBe(true);
      const bList = await request(ctx.http).get('/v1/users').set('Authorization', `Bearer ${adminB}`);
      expect((bList.body as { email: string }[]).some((user) => user.email === email)).toBe(false);

      const duplicate = await request(ctx.http)
        .post('/v1/users')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ email, name: 'E2E Support', roles: ['SUPPORT'] });
      expect(duplicate.status).toBe(409);
      expect(asEnvelope(duplicate.body).code).toBe('EMAIL_EXISTS');
    }, TIMEOUT);

    it('PATCH /v1/users of another tenant staff user is NOT_FOUND', async () => {
      const response = await request(ctx.http)
        .patch(`/v1/users/${seed.B.makerId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ active: true });
      expect(response.status).toBe(404);
      expect(asEnvelope(response.body).code).toBe('NOT_FOUND');
    }, TIMEOUT);

    it('PATCH /v1/users of the own tenant opens a PENDING approval without changing roles yet', async () => {
      const before = await request(ctx.http).get('/v1/users').set('Authorization', `Bearer ${adminA}`);
      const rolesBefore = (before.body as { staff_user_id: string; roles: string[] }[]).find((user) => user.staff_user_id === seed.A.makerId)?.roles;

      const response = await request(ctx.http)
        .patch(`/v1/users/${seed.A.makerId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ roles: ['SUPPORT'] });
      expect(response.status).toBe(200);
      expect(typeof response.body.approval_id).toBe('string');
      userApprovalA = response.body.approval_id as string;

      const after = await request(ctx.http).get('/v1/users').set('Authorization', `Bearer ${adminA}`);
      const rolesAfter = (after.body as { staff_user_id: string; roles: string[] }[]).find((user) => user.staff_user_id === seed.A.makerId)?.roles;
      expect(rolesAfter).toEqual(rolesBefore);
    }, TIMEOUT);

    it('GET /v1/approvals is tenant-scoped: A never sees the B approval', async () => {
      const aList = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${checkerA}`);
      expect(aList.status).toBe(200);
      const aIds = (aList.body as { approval_id: string }[]).map((entry) => entry.approval_id);
      expect(aIds).toContain(userApprovalA);
      expect(aIds).not.toContain(approvalB);

      const bList = await request(ctx.http).get('/v1/approvals').set('Authorization', `Bearer ${checkerB}`);
      const bIds = (bList.body as { approval_id: string }[]).map((entry) => entry.approval_id);
      expect(bIds).toContain(approvalB);
      expect(bIds).not.toContain(userApprovalA);
    }, TIMEOUT);

    it('tenant A cannot approve or reject tenant B approvals (row level security hides the row: NOT_FOUND)', async () => {
      const approve = await request(ctx.http)
        .post(`/v1/approvals/${approvalB}/approve`)
        .set('Authorization', `Bearer ${checkerA}`);
      expect(approve.status).toBe(404);
      expect(asEnvelope(approve.body).code).toBe('NOT_FOUND');

      const reject = await request(ctx.http)
        .post(`/v1/approvals/${approvalB}/reject`)
        .set('Authorization', `Bearer ${checkerA}`)
        .send({ reason: 'nope' });
      expect(reject.status).toBe(404);
      expect(asEnvelope(reject.body).code).toBe('NOT_FOUND');
    }, TIMEOUT);

    it('reject requires a reason; a rejected approval refuses approve (INVALID_TRANSITION)', async () => {
      const noReason = await request(ctx.http)
        .post(`/v1/approvals/${userApprovalA}/reject`)
        .set('Authorization', `Bearer ${checkerA}`)
        .send({});
      expect(noReason.status).toBe(422);
      expect(asEnvelope(noReason.body).code).toBe('REASON_REQUIRED');

      const rejected = await request(ctx.http)
        .post(`/v1/approvals/${userApprovalA}/reject`)
        .set('Authorization', `Bearer ${checkerA}`)
        .send({ reason: 'not this quarter' });
      expect(rejected.status).toBe(201);
      expect(rejected.body.status).toBe('REJECTED');

      const approveAfter = await request(ctx.http)
        .post(`/v1/approvals/${userApprovalA}/approve`)
        .set('Authorization', `Bearer ${checkerA}`);
      expect(approveAfter.status).toBe(409);
      expect(asEnvelope(approveAfter.body).code).toBe('INVALID_TRANSITION');
    }, TIMEOUT);
  });

  describe('the no-tenant case: row level security fails closed', () => {
    it('a transaction with no app.tenant_id set reads ZERO rows from every tenant table, though the rows exist', async () => {
      const tables = ['shop_membership', 'approval', 'audit_record', 'consent_record'] as const;
      for (const table of tables) {
        const withoutTenant = await withTenantTransaction(ctx.db, null, async (trx) => {
          const result = await trx.executeQuery(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (await import('kysely')).sql.raw(`select count(*)::int as count from ${table}`).compile(trx),
          );
          return (result.rows[0] as { count: number }).count;
        }, { allowPlatformOps: true });
        expect(withoutTenant, `${table} must be invisible without a tenant`).toBe(0);
      }

      // The contrast: the same tables WITH the tenant bind hold real rows.
      const withTenant = await withTenantTransaction(ctx.db, seed.A.tenantId, async (trx) => {
        const memberships = await trx.executeQuery(
          (await import('kysely')).sql`select count(*)::int as count from shop_membership`.compile(trx),
        );
        return (memberships.rows[0] as { count: number }).count;
      });
      expect(withTenant).toBeGreaterThan(0);
    }, TIMEOUT);

    it('the kernel refuses a tenant-less transaction without allowPlatformOps (MissingTenantError)', async () => {
      await expect(
        withTenantTransactionOn({ open: (fn) => fn(null as never) }, null, async () => 1),
      ).rejects.toThrow(MissingTenantError);
    }, TIMEOUT);
  });
});
