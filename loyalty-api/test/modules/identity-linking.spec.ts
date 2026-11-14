import { describe, expect, it } from 'vitest';
import { hashOtp } from '../../src/common/auth/otp';
import { OtpExpiredError } from '../../src/modules/identity/shop-identity.service';
import { OtpInvalidError } from '../../src/common/auth/otp';
import {
  ConsentRequiredError,
  LinkChallenge,
  assertLinkConsent,
  maskPhone,
  verifyLinkCode,
} from '../../src/modules/identity/linking.service';

/** The linking decision cores: consent first, then the code, both before any write. */
describe('the link confirmation decision', () => {
  const now = new Date('2026-11-14T12:00:00Z');

  function openChallenge(overrides: Partial<LinkChallenge> = {}): LinkChallenge {
    return {
      code_hash: 'unused',
      expires_at: new Date(now.getTime() + 5 * 60 * 1000),
      consumed_at: null,
      attempts: 0,
      ...overrides,
    };
  }

  it('refuses anything but literal consent true before any write', async () => {
    for (const consent of [undefined, false, null, 'true', 1]) {
      expect(() => assertLinkConsent(consent)).toThrow(ConsentRequiredError);
    }
    expect(() => assertLinkConsent(true)).not.toThrow();
  });

  it('refuses a wrong code with OTP_INVALID and keeps the challenge open', async () => {
    const challenge: LinkChallenge = { ...openChallenge(), code_hash: await hashOtp('123456') };
    await expect(verifyLinkCode(challenge, '654321', now)).rejects.toThrow(OtpInvalidError);
  });

  it('accepts the right code', async () => {
    const challenge: LinkChallenge = { ...openChallenge(), code_hash: await hashOtp('123456') };
    await expect(verifyLinkCode(challenge, '123456', now)).resolves.toBeUndefined();
  });

  it('refuses an expired challenge with OTP_EXPIRED and a used one with OTP_INVALID', async () => {
    const expired: LinkChallenge = { ...openChallenge(), code_hash: await hashOtp('123456'), expires_at: new Date(now.getTime() - 1000) };
    await expect(verifyLinkCode(expired, '123456', now)).rejects.toThrow(OtpExpiredError);

    const consumed: LinkChallenge = { ...openChallenge(), code_hash: await hashOtp('123456'), consumed_at: now };
    await expect(verifyLinkCode(consumed, '123456', now)).rejects.toThrow(OtpInvalidError);
  });

  it('refuses a missing challenge and a locked one with OTP_INVALID', async () => {
    await expect(verifyLinkCode(undefined, '123456', now)).rejects.toThrow(OtpInvalidError);
    const locked: LinkChallenge = { ...openChallenge(), code_hash: await hashOtp('123456'), attempts: 5 };
    await expect(verifyLinkCode(locked, '123456', now)).rejects.toThrow(OtpInvalidError);
  });

  it('masks the phone to the country prefix and the last three digits', () => {
    expect(maskPhone('+84912345678')).toBe('+84******678');
  });
});
