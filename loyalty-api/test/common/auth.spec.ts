import { describe, expect, it } from 'vitest';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AccessTokenInvalidError,
  evaluateRefresh,
  hashRefreshToken,
  newRefreshToken,
  RefreshTokenRecord,
  signAccessToken,
  verifyAccessToken,
} from '../../src/common/auth/tokens';
import { AccountLockedError, CredentialsInvalidError, hashPassword, recordFailedLogin, verifyPassword, verifyTotp } from '../../src/common/auth/credentials';
import { generateOtp, hashOtp, OtpRateLimiter, RateLimitedError, verifyOtp } from '../../src/common/auth/otp';
import { bumpLockout, emptyLockState, hashPin, isLocked, PinInvalidError, PinWeakError, resetLock, validatePinFormat, verifyPin } from '../../src/common/auth/pin';
import { computeHmac, InvalidHmacError, NonceStore, ReplayError, verifyDistributorSignature } from '../../src/common/auth/hmac';

const secret = 'test-signing-secret';

describe('access tokens', () => {
  it('round-trips shop claims through sign and verify', async () => {
    const token = await signAccessToken(
      { kind: 'shop', shopIdentityId: 'si-1', tenantId: 't-1', membershipId: 'm-1' },
      secret,
    );
    const claims = await verifyAccessToken(token, secret);
    expect(claims).toMatchObject({ kind: 'shop', shopIdentityId: 'si-1', tenantId: 't-1', membershipId: 'm-1' });
  });

  it('round-trips staff claims with roles', async () => {
    const token = await signAccessToken({ kind: 'staff', staffUserId: 'u-1', tenantId: 't-1', roles: ['Sales Rep'] }, secret);
    const claims = await verifyAccessToken(token, secret);
    expect(claims).toMatchObject({ kind: 'staff', staffUserId: 'u-1', roles: ['Sales Rep'] });
  });

  it('expires after 15 minutes and rejects a wrong signature', async () => {
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    const token = await signAccessToken({ kind: 'staff', staffUserId: 'u-1', tenantId: 't-1', roles: [] }, secret);
    await expect(verifyAccessToken(token, 'other-secret')).rejects.toThrow(AccessTokenInvalidError);
    await expect(verifyAccessToken('not-a-token', secret)).rejects.toThrow(AccessTokenInvalidError);
  });
});

describe('refresh rotation', () => {
  const now = new Date('2026-11-14T12:00:00Z');
  const deviceId = 'device-1';

  function stored(record: RefreshTokenRecord): RefreshTokenRecord {
    return record;
  }

  it('rotates a live token in the same family', () => {
    const first = newRefreshToken('SHOP', 'si-1', deviceId, 'family-1', now);
    const presented = first.token;
    const outcome = evaluateRefresh(presented, deviceId, stored(first.record), now);
    expect(outcome.action).toBe('rotate');
    if (outcome.action === 'rotate') {
      expect(outcome.record.familyId).toBe('family-1');
      expect(outcome.record.tokenHash).not.toBe(first.record.tokenHash);
    }
  });

  it('treats reuse of a rotated token as family compromise', () => {
    const first = newRefreshToken('SHOP', 'si-1', deviceId, 'family-1', now);
    const rotated = newRefreshToken('SHOP', 'si-1', deviceId, 'family-1', now);
    const rotatedRecord: RefreshTokenRecord = {
      ...rotated.record,
      revokedAt: null,
    };
    // The old record is marked revoked after rotation.
    const oldRecord: RefreshTokenRecord = { ...first.record, revokedAt: new Date(now.getTime() + 1000) };
    const outcome = evaluateRefresh(first.token, deviceId, stored(oldRecord), now);
    expect(outcome.action).toBe('revokeFamily');
    void rotatedRecord;
  });

  it('rejects an unknown hash, a device mismatch and an expired token', () => {
    const record = newRefreshToken('STAFF', 'u-1', deviceId, 'family-2', now).record;
    expect(evaluateRefresh('unknown-token', deviceId, record, now).action).toBe('reject');
    expect(evaluateRefresh(newRefreshToken('STAFF', 'u-1', 'device-2', 'family-2', now).token, deviceId, record, now).action).toBe('reject');
    const expired: RefreshTokenRecord = { ...record, expiresAt: new Date(now.getTime() - 1000) };
    const freshToken = newRefreshToken('STAFF', 'u-1', deviceId, 'family-2', now);
    expect(evaluateRefresh(freshToken.token, deviceId, expired, now).action).toBe('reject');
  });

  it('stores only the hash of the presented token', () => {
    const created = newRefreshToken('SHOP', 'si-1', deviceId, 'family-3', now);
    expect(created.record.tokenHash).toBe(hashRefreshToken(created.token));
    expect(created.record.tokenHash).not.toContain(created.token);
  });
});

describe('staff credentials', () => {
  it('hashes and verifies a password, refusing a wrong one', async () => {
    const hash = await hashPassword('correct horse battery staple');
    await verifyPassword(hash, 'correct horse battery staple');
    await expect(verifyPassword(hash, 'wrong password')).rejects.toThrow(CredentialsInvalidError);
    await expect(verifyPassword(null, 'any')).rejects.toThrow(CredentialsInvalidError);
  });

  it('verifies a TOTP code against the secret', () => {
    const secretTotp = 'KRSXG5CTMVRXEZLU';
    // A wrong code is refused; the authenticator window is not used here.
    expect(() => verifyTotp(secretTotp, '000000')).toThrow();
  });

  it('locks the staff account after 5 failed logins for 15 minutes', () => {
    const now = new Date('2026-11-14T12:00:00Z');
    let state = emptyLockState;
    for (let i = 0; i < 4; i++) {
      state = recordFailedLogin(state, now);
    }
    expect(isLocked(state, now)).toBe(false);
    expect(() => recordFailedLogin(state, now)).toThrow(AccountLockedError);
    const fifth = bumpLockout(state, now, 5, 15);
    expect(isLocked(fifth, now)).toBe(true);
    expect(fifth.lockedUntil?.getTime()).toBe(now.getTime() + 15 * 60 * 1000);
  });
});

describe('one-time codes', () => {
  it('generates 6-digit codes and verifies them against the hash', async () => {
    const code = generateOtp();
    expect(code).toMatch(/^\d{6}$/);
    const hash = await hashOtp(code);
    await verifyOtp(hash, code);
    await expect(verifyOtp(hash, '000000').then(() => undefined)).rejects.toThrow();
  });

  it('refuses the 4th code for one phone within 15 minutes', async () => {
    const counts: Record<string, { count: number }> = {};
    const store = {
      incr: async (key: string, ttl: number) => {
        void ttl;
        counts[key] = { count: (counts[key]?.count ?? 0) + 1 };
        return counts[key].count;
      },
    };
    const limiter = new OtpRateLimiter(store);
    const phone = Buffer.from('phone-hmac').toString('hex');
    for (let i = 0; i < 3; i++) {
      await limiter.countRequest(phone, 'device-1');
    }
    await expect(limiter.countRequest(phone, 'device-1')).rejects.toThrow(RateLimitedError);
  });

  it('refuses the 11th code for one device within a day', async () => {
    const counts: Record<string, { count: number }> = {};
    const store = {
      incr: async (key: string, ttl: number) => {
        void ttl;
        counts[key] = { count: (counts[key]?.count ?? 0) + 1 };
        return counts[key].count;
      },
    };
    const limiter = new OtpRateLimiter(store);
    for (let i = 0; i < 10; i++) {
      const phone = Buffer.from(`phone-${i}`).toString('hex');
      await limiter.countRequest(phone, 'device-1');
    }
    const eleventhPhone = Buffer.from('phone-10').toString('hex');
    await expect(limiter.countRequest(eleventhPhone, 'device-1')).rejects.toThrow(RateLimitedError);
  });
});

describe('redemption PIN', () => {
  it('requires exactly 6 digits', async () => {
    validatePinFormat('123456');
    expect(() => validatePinFormat('12345')).toThrow(PinWeakError);
    expect(() => validatePinFormat('1234567')).toThrow(PinWeakError);
    expect(() => validatePinFormat('abcdef')).toThrow(PinWeakError);
    await expect(hashPin('12345')).rejects.toThrow(PinWeakError);
  });

  it('verifies the PIN or throws PIN_INVALID', async () => {
    const hash = await hashPin('012345');
    await verifyPin(hash, '012345');
    await expect(verifyPin(hash, '654321')).rejects.toThrow(PinInvalidError);
  });

  it('locks redemption after 5 wrong entries for 15 minutes and clears on reset', () => {
    const now = new Date('2026-11-14T12:00:00Z');
    let state = emptyLockState;
    for (let i = 0; i < 5; i++) {
      state = bumpLockout(state, now, 5, 15);
    }
    expect(isLocked(state, now)).toBe(true);
    expect(isLocked(state, new Date(now.getTime() + 15 * 60 * 1000 + 1))).toBe(false);
    expect(resetLock(state).failedCount).toBe(0);
    expect(isLocked(resetLock(state), now)).toBe(false);
    const oneMore = bumpLockout(emptyLockState, now, 5, 15);
    expect(oneMore.failedCount).toBe(1);
  });
});

describe('distributor HMAC signatures', () => {
  const hmacSecret = 'distributor-secret';
  const body = '{"lines":[]}';
  const timestamp = '1794639600';
  const nonce = 'nonce-1';
  const now = new Date(Number(timestamp) * 1000 + 30 * 1000);
  const signature = computeHmac(hmacSecret, timestamp, nonce, body);

  function storeWithSeen(seen: string[]): NonceStore {
    return {
      hasOrAdd: async (n: string) => {
        if (seen.includes(n)) {
          return true;
        }
        seen.push(n);
        return false;
      },
    };
  }

  it('accepts a valid signature inside the window', async () => {
    await verifyDistributorSignature({ secret: hmacSecret, timestamp, nonce, body, signature }, storeWithSeen([]), now);
  });

  it('refuses a tampered body', async () => {
    await expect(
      verifyDistributorSignature(
        { secret: hmacSecret, timestamp, nonce, body: '{"lines":["tampered"]}', signature },
        storeWithSeen([]),
        now,
      ),
    ).rejects.toThrow(InvalidHmacError);
  });

  it('refuses a stale timestamp and a replayed nonce', async () => {
    const staleTimestamp = String(Math.floor(now.getTime() / 1000) - 6 * 60);
    const staleSig = computeHmac(hmacSecret, staleTimestamp, nonce, body);
    await expect(
      verifyDistributorSignature({ secret: hmacSecret, timestamp: staleTimestamp, nonce, body, signature: staleSig }, storeWithSeen([]), now),
    ).rejects.toThrow(ReplayError);
    await expect(
      verifyDistributorSignature({ secret: hmacSecret, timestamp, nonce, body, signature }, storeWithSeen([nonce]), now),
    ).rejects.toThrow(ReplayError);
  });
});
