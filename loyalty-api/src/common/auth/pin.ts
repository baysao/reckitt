import argon2 from 'argon2';

/**
 * Redemption PIN machinery: 6 digits, stored as an argon2id hash on
 * shop_identity, five wrong entries lock redemption for 15 minutes, and a
 * one-time code reset clears the lock (spec section 12). The lock state is
 * pure so the rules are testable and reusable for the staff login lockout
 * (credentials.ts).
 */

/** Thrown when a PIN is not exactly 6 digits; maps to PIN_WEAK (api.md section 2). */
export class PinWeakError extends Error {
  constructor(message = 'a PIN is exactly 6 digits') {
    super(message);
    this.name = 'PinWeakError';
  }
}

/** Thrown when a wrong PIN is presented while the lock is active. */
export class PinLockedError extends Error {
  constructor(public readonly lockedUntil: Date) {
    super(`PIN is locked until ${lockedUntil.toISOString()}`);
    this.name = 'PinLockedError';
  }
}

/** Thrown when a PIN does not verify; maps to PIN_INVALID (api.md section 2). */
export class PinInvalidError extends Error {
  constructor(message = 'PIN is invalid') {
    super(message);
    this.name = 'PinInvalidError';
  }
}

export const PIN_LENGTH = 6;
export const PIN_MAX_FAILURES = 5;
export const PIN_LOCK_MINUTES = 15;

export interface LockState {
  readonly failedCount: number;
  readonly lockedUntil: Date | null;
}

export const emptyLockState: LockState = { failedCount: 0, lockedUntil: null };

/** Validates the format (exactly 6 digits); anything else is PIN_WEAK. */
export function validatePinFormat(pin: string): void {
  if (!/^\d{6}$/.test(pin)) {
    throw new PinWeakError();
  }
}

export async function hashPin(pin: string): Promise<string> {
  validatePinFormat(pin);
  return argon2.hash(pin);
}

/** Verifies a PIN against its hash. Throws PinInvalidError on mismatch. */
export async function verifyPin(hash: string | null, pin: string): Promise<void> {
  if (!hash || !(await argon2.verify(hash, pin))) {
    throw new PinInvalidError();
  }
}

/** True while the lock is active; the caller refuses redemption before hashing anything. */
export function isLocked(state: LockState, now: Date): boolean {
  return state.lockedUntil !== null && state.lockedUntil.getTime() > now.getTime();
}

/**
 * Bumps the failure counter by one and locks when the limit is hit. The
 * same rule serves the PIN (5 failures, 15 minutes) and the staff login.
 */
export function bumpLockout(state: LockState, now: Date, maxFailures: number, lockMinutes: number): LockState {
  const failedCount = state.failedCount + 1;
  const lockedUntil =
    failedCount >= maxFailures ? new Date(now.getTime() + lockMinutes * 60 * 1000) : state.lockedUntil;
  return { failedCount, lockedUntil };
}

/** One-time-code reset: clears the counter and any active lock. */
export function resetLock(_state: LockState): LockState {
  return emptyLockState;
}
