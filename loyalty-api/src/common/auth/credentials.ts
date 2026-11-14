import argon2 from 'argon2';
import { authenticator } from 'otplib';
import { bumpLockout, isLocked, LockState, resetLock } from './pin';

/**
 * Password and second-factor machinery for staff logins (argon2id hash,
 * TOTP second factor on every password login), plus the failed-login
 * lockout that surfaces as ACCOUNT_LOCKED (api.md section 2). Shops and
 * reps authenticate with a one-time code and never carry a password.
 */

/** Thrown when the presented password does not verify. */
export class CredentialsInvalidError extends Error {
  constructor(message = 'credentials are invalid') {
    super(message);
    this.name = 'CredentialsInvalidError';
  }
}

/** Thrown when the account is locked after repeated failed logins. */
export class AccountLockedError extends Error {
  constructor(public readonly lockedUntil: Date) {
    super(`account is locked until ${lockedUntil.toISOString()}`);
    this.name = 'AccountLockedError';
  }
}

/** Thrown when the presented TOTP code is wrong. */
export class TotpInvalidError extends Error {
  constructor(message = 'TOTP code is invalid') {
    super(message);
    this.name = 'TotpInvalidError';
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain);
}

/** Verifies a password against its argon2id hash. Throws CredentialsInvalidError on mismatch. */
export async function verifyPassword(hash: string | null, plain: string): Promise<void> {
  if (!hash || !(await argon2.verify(hash, plain))) {
    throw new CredentialsInvalidError();
  }
}

/** Verifies a TOTP code against the staff user's decrypted secret. Throws TotpInvalidError. */
export function verifyTotp(secret: string, code: string): void {
  if (!authenticator.verify({ token: code, secret })) {
    throw new TotpInvalidError();
  }
}

/** Failed-login lockout parameters: 5 failures lock the account for 15 minutes. */
export const STAFF_LOCKOUT_MAX_FAILURES = 5;
export const STAFF_LOCKOUT_MINUTES = 15;

/**
 * Returns the lock state after one more failed login, and throws
 * AccountLockedError when the new state is locked. Shares the pure lockout
 * rules with the redemption PIN (pin.ts), exactly once.
 */
export function recordFailedLogin(state: LockState, now: Date): LockState {
  const bumped = bumpLockout(state, now, STAFF_LOCKOUT_MAX_FAILURES, STAFF_LOCKOUT_MINUTES);
  if (isLocked(bumped, now)) {
    throw new AccountLockedError(bumped.lockedUntil as Date);
  }
  return bumped;
}

/** Clears the failed-login counter after a successful login or an unlock. */
export function clearFailedLogin(state: LockState): LockState {
  return resetLock(state);
}
