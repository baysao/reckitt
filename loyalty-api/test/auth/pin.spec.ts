import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { PIN_LOCK_MINUTES, PIN_MAX_FAILURES } from '../../src/common/auth/pin';
import { asEnvelope, bootApi, E2EApp, insertKnownCodeChallenge, membershipByPhone, pinLockState, uniquePhone, uniqueRun } from '../support/e2e-app';
import { seededState, SeededState } from '../support/seeded-state';

/**
 * The redemption PIN (api.md section 2 PUT /v1/me/pin and POST
 * /v1/me/pin/reset; section 1 rate limits: five wrong entries lock for 15
 * minutes, reset by one-time code). The suite runs against the real API
 * over the compose database with a dedicated shop identity (imported
 * through POST /v1/shops/imports, so the shared seeded identity's PIN
 * state is untouched).
 *
 * The lock is observable BOTH ways, and both are asserted: through the
 * API, where the next attempt is refused with 409 PIN_LOCKED even when
 * the correct current PIN is presented, and through a direct row read of
 * shop_identity.pin_failed_count / pin_locked_until (the pinLockState
 * helper). The redemption consumer itself lands with the ledger (phase
 * 2); the lock state machine and the reset clearing it are phase 1
 * surface.
 *
 * The one-time code for the reset comes from the documented phase 1
 * pattern (insertKnownCodeChallenge): an otp_challenge row with a KNOWN
 * code, because the SMS/ZNS delivery adapter is a later-phase seam.
 */

const TIMEOUT = 30000;

describe('redemption PIN (e2e, compose database)', () => {
  let ctx: E2EApp;
  let seed: SeededState;
  let adminA: string;
  let shopToken: string;
  let shopIdentityId: string;
  let phone: string;

  beforeAll(async () => {
    ctx = await bootApi();
    seed = await seededState(ctx);
    adminA = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.adminId, roles: ['SUPER_ADMIN'] });

    phone = uniquePhone();
    const imported = await request(ctx.http)
      .post('/v1/shops/imports')
      .set('Authorization', `Bearer ${adminA}`)
      .attach('file', Buffer.from(`shop_name,phone,channel,outlet_type\nE2E Pin Shop ${uniqueRun()},${phone},GT,SHOP\n`, 'utf8'), { filename: 'pin-shop.csv', contentType: 'text/csv' });
    expect(imported.status).toBe(202);
    const membership = (await membershipByPhone(ctx, seed.A.tenantId, phone)) as { membership_id: string; shop_identity_id: string };
    shopIdentityId = membership.shop_identity_id;
    shopToken = await ctx.shopToken({ tenantId: seed.A.tenantId, shopIdentityId, membershipId: membership.membership_id });
  }, 60000);

  afterAll(async () => {
    await ctx.close();
  }, TIMEOUT);

  it('a new identity has no PIN (GET /v1/me pin_set false) and setting one returns 204', async () => {
    const before = await request(ctx.http).get('/v1/me').set('Authorization', `Bearer ${shopToken}`);
    expect(before.status).toBe(200);
    expect(before.body.pin_set).toBe(false);

    const set = await request(ctx.http)
      .put('/v1/me/pin')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ new_pin: '123456' });
    expect(set.status).toBe(204);

    const after = await request(ctx.http).get('/v1/me').set('Authorization', `Bearer ${shopToken}`);
    expect(after.body.pin_set).toBe(true);
  }, TIMEOUT);

  it('a PIN that is not six digits is PIN_WEAK; a missing current PIN is PIN_INVALID', async () => {
    const weak = await request(ctx.http)
      .put('/v1/me/pin')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ new_pin: 'abc' });
    expect(weak.status).toBe(400);
    expect(asEnvelope(weak.body).code).toBe('PIN_WEAK');

    const noCurrent = await request(ctx.http)
      .put('/v1/me/pin')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ new_pin: '654321' });
    expect(noCurrent.status).toBe(400);
    expect(asEnvelope(noCurrent.body).code).toBe('PIN_INVALID');
  }, TIMEOUT);

  it('five wrong current PIN entries lock: PIN_INVALID each time, then the row reads locked', async () => {
    const lockBefore = await pinLockState(ctx, shopIdentityId);
    expect(lockBefore.failed_count).toBe(0);

    for (let attempt = 1; attempt <= PIN_MAX_FAILURES; attempt += 1) {
      const wrong = await request(ctx.http)
        .put('/v1/me/pin')
        .set('Authorization', `Bearer ${shopToken}`)
        .send({ current_pin: '000000', new_pin: '654321' });
      expect(wrong.status).toBe(422);
      expect(asEnvelope(wrong.body).code).toBe('PIN_INVALID');
    }

    // The direct row read: five failures recorded, the lock set for 15 minutes.
    const lock = await pinLockState(ctx, shopIdentityId);
    expect(lock.failed_count).toBe(PIN_MAX_FAILURES);
    expect(lock.locked_until).not.toBeNull();
    const lockedUntil = new Date(lock.locked_until as string).getTime();
    const now = Date.now();
    expect(lockedUntil).toBeGreaterThan(now);
    expect(lockedUntil).toBeLessThanOrEqual(now + PIN_LOCK_MINUTES * 60 * 1000 + 1000);
  }, TIMEOUT);

  it('while locked even the CORRECT current PIN is refused (PIN_LOCKED)', async () => {
    const response = await request(ctx.http)
      .put('/v1/me/pin')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ current_pin: '123456', new_pin: '654321' });
    expect(response.status).toBe(409);
    expect(asEnvelope(response.body).code).toBe('PIN_LOCKED');
  }, TIMEOUT);

  it('a wrong-code reset attempt is OTP_INVALID and does not clear the lock', async () => {
    const otpId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'PIN_RESET', code: '123456' });
    const response = await request(ctx.http)
      .post('/v1/me/pin/reset')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ otp_request_id: otpId, code: '000000', new_pin: '654321' });
    expect(response.status).toBe(422);
    expect(asEnvelope(response.body).code).toBe('OTP_INVALID');

    const lock = await pinLockState(ctx, shopIdentityId);
    expect(lock.failed_count).toBe(PIN_MAX_FAILURES);
    expect(lock.locked_until).not.toBeNull();
  }, TIMEOUT);

  it('the one-time-code reset clears the lock and sets the new PIN', async () => {
    const otpId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'PIN_RESET', code: '123456' });
    const response = await request(ctx.http)
      .post('/v1/me/pin/reset')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ otp_request_id: otpId, code: '123456', new_pin: '654321' });
    expect(response.status).toBe(204);

    const lock = await pinLockState(ctx, shopIdentityId);
    expect(lock.failed_count).toBe(0);
    expect(lock.locked_until).toBeNull();

    // The reset PIN is active: changing it with the right current PIN works again.
    const change = await request(ctx.http)
      .put('/v1/me/pin')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ current_pin: '654321', new_pin: '777777' });
    expect(change.status).toBe(204);

    // The reset consumed the challenge; reusing it is refused.
    const reuse = await request(ctx.http)
      .post('/v1/me/pin/reset')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ otp_request_id: otpId, code: '123456', new_pin: '888888' });
    expect(reuse.status).toBe(422);
    expect(asEnvelope(reuse.body).code).toBe('OTP_INVALID');
  }, TIMEOUT);

  it('a successful PIN change resets the failure counter to zero', async () => {
    const change = await request(ctx.http)
      .put('/v1/me/pin')
      .set('Authorization', `Bearer ${shopToken}`)
      .send({ current_pin: '777777', new_pin: '999999' });
    expect(change.status).toBe(204);
    const lock = await pinLockState(ctx, shopIdentityId);
    expect(lock.failed_count).toBe(0);
    expect(lock.locked_until).toBeNull();
  }, TIMEOUT);
});
