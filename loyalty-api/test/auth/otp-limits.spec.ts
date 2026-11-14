import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { asEnvelope, bootApi, E2EApp, insertKnownCodeChallenge, uniquePhone, uniqueRun } from '../support/e2e-app';

/**
 * The one-time-code limits and the verify flow (api.md section 1 rate
 * limits and section 2 POST /v1/auth/otp/request + POST /v1/auth/otp/verify),
 * through the real API over the compose stack: the rate counters live in
 * the compose Redis, the challenge rows in the compose postgres.
 *
 * Limits: the 4th code for one phone within 15 minutes and the 11th for
 * one device within a day are refused with 429 RATE_LIMITED. The device
 * case uses a fresh phone per request so only the device counter moves.
 *
 * Verify e2e without an SMS adapter (the documented phase 1 pattern): the
 * setup inserts the otp_challenge row through the kernel with a KNOWN
 * code (hashOtp('123456') at rest), then POST /v1/auth/otp/verify runs
 * the real verification against that stored argon2 hash. All fixture
 * phones and devices are unique per run, so the Redis counters converge.
 */

const TIMEOUT = 30000;
const KNOWN_CODE = '123456';

async function requestOtp(ctx: E2EApp, phone: string, deviceId: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await request(ctx.http)
    .post('/v1/auth/otp/request')
    .send({ phone, channel: 'SMS', device_id: deviceId });
  return { status: response.status, body: response.body };
}

describe('one-time-code limits (e2e, compose stack)', () => {
  let ctx: E2EApp;

  beforeAll(async () => {
    ctx = await bootApi();
  }, TIMEOUT);

  afterAll(async () => {
    await ctx.close();
  }, TIMEOUT);

  it('the 4th code for one phone in 15 minutes is RATE_LIMITED; another phone is unaffected', async () => {
    const phone = uniquePhone();
    const device = `e2e-phone-limit-${uniqueRun()}`;

    for (let count = 1; count <= 3; count += 1) {
      const response = await requestOtp(ctx, phone, device);
      expect(response.status, `request ${count} for one phone should pass`).toBe(200);
    }

    const fourth = await requestOtp(ctx, phone, device);
    expect(fourth.status).toBe(429);
    expect(asEnvelope(fourth.body).code).toBe('RATE_LIMITED');

    // The counter is per phone: a different phone on the same device still passes.
    const otherPhone = await requestOtp(ctx, uniquePhone(), device);
    expect(otherPhone.status).toBe(200);
  }, TIMEOUT);

  it('the 11th code for one device in a day is RATE_LIMITED, with a fresh phone per request', async () => {
    const device = `e2e-device-limit-${uniqueRun()}`;

    for (let count = 1; count <= 10; count += 1) {
      const response = await requestOtp(ctx, uniquePhone(), device);
      expect(response.status, `request ${count} for one device should pass`).toBe(200);
    }

    const eleventh = await requestOtp(ctx, uniquePhone(), device);
    expect(eleventh.status).toBe(429);
    expect(asEnvelope(eleventh.body).code).toBe('RATE_LIMITED');
  }, TIMEOUT);

  it('verify with the known-code challenge pattern issues a device-bound refresh token', async () => {
    const phone = uniquePhone();
    const device = `e2e-verify-${uniqueRun()}`;
    const requestId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'LOGIN', code: KNOWN_CODE });

    const response = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: KNOWN_CODE, phone, device_id: device, device_name: 'E2E Device' });
    expect(response.status).toBe(200);
    expect(typeof response.body.refresh_token).toBe('string');
    expect(response.body.refresh_token).not.toBe('');
    expect(typeof response.body.identity.id).toBe('string');
    // A brand-new phone: zero memberships until a link lands.
    expect(response.body.memberships_count).toBe(0);
  }, TIMEOUT);

  it('verify refuses a wrong code (OTP_INVALID) without consuming the challenge', async () => {
    const phone = uniquePhone();
    const device = `e2e-wrong-${uniqueRun()}`;
    const requestId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'LOGIN', code: KNOWN_CODE });

    const wrong = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: '000000', phone, device_id: device });
    expect(wrong.status).toBe(422);
    expect(asEnvelope(wrong.body).code).toBe('OTP_INVALID');

    const right = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: KNOWN_CODE, phone, device_id: device });
    expect(right.status).toBe(200);
  }, TIMEOUT);

  it('verify checks the phone against the challenge (OTP_INVALID on a mismatch)', async () => {
    const phone = uniquePhone();
    const requestId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'LOGIN', code: KNOWN_CODE });

    const response = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: KNOWN_CODE, phone: uniquePhone(), device_id: 'e2e' });
    expect(response.status).toBe(422);
    expect(asEnvelope(response.body).code).toBe('OTP_INVALID');
  }, TIMEOUT);

  it('a consumed challenge is OTP_INVALID; an expired one is OTP_EXPIRED', async () => {
    const phone = uniquePhone();
    const device = `e2e-consumed-${uniqueRun()}`;
    const requestId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'LOGIN', code: KNOWN_CODE });
    const first = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: KNOWN_CODE, phone, device_id: device });
    expect(first.status).toBe(200);

    const reuse = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: KNOWN_CODE, phone, device_id: device });
    expect(reuse.status).toBe(422);
    expect(asEnvelope(reuse.body).code).toBe('OTP_INVALID');

    const expiredId = await insertKnownCodeChallenge(ctx, { phone: uniquePhone(), purpose: 'LOGIN', code: KNOWN_CODE, expiresInMs: -1000 });
    const expired = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: expiredId, code: KNOWN_CODE, phone: uniquePhone(), device_id: 'e2e' });
    expect(expired.status).toBe(422);
    expect(asEnvelope(expired.body).code).toBe('OTP_EXPIRED');
  }, TIMEOUT);

  it('five wrong codes lock the challenge (OTP_LOCKED)', async () => {
    const phone = uniquePhone();
    const device = `e2e-locked-${uniqueRun()}`;
    const requestId = await insertKnownCodeChallenge(ctx, { phone, purpose: 'LOGIN', code: KNOWN_CODE });

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const wrong = await request(ctx.http)
        .post('/v1/auth/otp/verify')
        .send({ request_id: requestId, code: '000000', phone, device_id: device });
      expect(wrong.status, `wrong attempt ${attempt} is OTP_INVALID`).toBe(422);
      expect(asEnvelope(wrong.body).code).toBe('OTP_INVALID');
    }

    const locked = await request(ctx.http)
      .post('/v1/auth/otp/verify')
      .send({ request_id: requestId, code: KNOWN_CODE, phone, device_id: device });
    expect(locked.status).toBe(409);
    expect(asEnvelope(locked.body).code).toBe('OTP_LOCKED');
  }, TIMEOUT);
});
