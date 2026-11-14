import { randomInt } from 'node:crypto';
import argon2 from 'argon2';

/**
 * One-time code machinery for shop, rep and PIN-reset flows. Codes are 6
 * digits, valid 5 minutes, hashed at rest; rate limits are counted in
 * Redis by phone_hmac and device id (spec section 12): 3 per phone per 15
 * minutes and 10 per device per day. The Redis client stays with the
 * caller; the limiter takes an incr-with-ttl seam so the rules are
 * testable without Redis.
 */

/** Thrown when a rate limit is exceeded; maps to RATE_LIMITED (api.md section 2). */
export class RateLimitedError extends Error {
  constructor(message = 'rate limit exceeded') {
    super(message);
    this.name = 'RateLimitedError';
  }
}

/** Thrown when a presented code does not verify; maps to OTP_INVALID (api.md section 2). */
export class OtpInvalidError extends Error {
  constructor(message = 'one-time code is invalid') {
    super(message);
    this.name = 'OtpInvalidError';
  }
}

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_PHONE_LIMIT = 3;
export const OTP_PHONE_WINDOW_SECONDS = 15 * 60;
export const OTP_DEVICE_LIMIT = 10;
export const OTP_DEVICE_WINDOW_SECONDS = 24 * 60 * 60;

/** Generates a uniformly random 6-digit code, leading zeros included. */
export function generateOtp(): string {
  return randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, '0');
}

/** Hashes a code at rest (argon2id, same primitive as the PIN hash). */
export async function hashOtp(code: string): Promise<string> {
  return argon2.hash(code);
}

/** Verifies a presented code against the stored hash, or throws OtpInvalidError. */
export async function verifyOtp(codeHash: string, code: string): Promise<void> {
  if (!(await argon2.verify(codeHash, code))) {
    throw new OtpInvalidError();
  }
}

export interface OtpRateStore {
  /** Increments the counter at key, creating it with the ttl when new; returns the new count. */
  incr(key: string, ttlSeconds: number): Promise<number>;
}

const phoneKey = (phoneHmac: string) => `ratelimit:otp:phone:${phoneHmac}`;
const deviceKey = (deviceId: string) => `ratelimit:otp:device:${deviceId}`;

/**
 * The one-time-code rate limiter. Counts one phone use and one device use
 * per request, in Redis, and throws RateLimitedError the moment either
 * limit is crossed, so the 4th request for one phone within 15 minutes and
 * the 11th for one device within a day are refused.
 */
export class OtpRateLimiter {
  constructor(private readonly store: OtpRateStore) {}

  async countRequest(phoneHmac: string, deviceId: string | null): Promise<void> {
    const phoneCount = await this.store.incr(phoneKey(phoneHmac), OTP_PHONE_WINDOW_SECONDS);
    if (phoneCount > OTP_PHONE_LIMIT) {
      throw new RateLimitedError(`more than ${OTP_PHONE_LIMIT} one-time codes for one phone in 15 minutes`);
    }
    if (deviceId) {
      const deviceCount = await this.store.incr(deviceKey(deviceId), OTP_DEVICE_WINDOW_SECONDS);
      if (deviceCount > OTP_DEVICE_LIMIT) {
        throw new RateLimitedError(`more than ${OTP_DEVICE_LIMIT} one-time codes for one device in a day`);
      }
    }
  }
}
