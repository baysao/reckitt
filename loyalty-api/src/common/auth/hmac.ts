import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Distributor and partner request authentication (api.md section 1): an
 * OAuth client-credential pair plus an HMAC-SHA256 signature over the
 * request body, the timestamp and the nonce, with a 5-minute replay
 * window. The signature canonical form is
 * `${timestamp}\n${nonce}\n${body}` with the body as the exact bytes sent.
 * Nonce storage stays with the caller through the NonceStore seam.
 */

export const HMAC_REPLAY_WINDOW_SECONDS = 5 * 60;

/** Thrown when the signature does not verify; maps to the 401 envelope. */
export class InvalidHmacError extends Error {
  constructor(message = 'HMAC signature is invalid') {
    super(message);
    this.name = 'InvalidHmacError';
  }
}

/** Thrown when the timestamp is outside the window or the nonce was already used. */
export class ReplayError extends Error {
  constructor(message = 'request is outside the replay window or the nonce was already used') {
    super(message);
    this.name = 'ReplayError';
  }
}

export interface NonceStore {
  /** Returns false when the nonce is new (and records it); true when it was already used. */
  hasOrAdd(nonce: string): Promise<boolean>;
}

export interface HmacRequestParts {
  readonly secret: string;
  readonly timestamp: string;
  readonly nonce: string;
  readonly body: string;
  readonly signature: string;
}

export function canonicalHmacPayload(timestamp: string, nonce: string, body: string): string {
  return `${timestamp}\n${nonce}\n${body}`;
}

export function computeHmac(secret: string, timestamp: string, nonce: string, body: string): string {
  return createHmac('sha256', secret).update(canonicalHmacPayload(timestamp, nonce, body), 'utf-8').digest('hex');
}

/**
 * Verifies a distributor request: timestamp inside the 5-minute window,
 * nonce unused (recorded through the store), then a timing-safe signature
 * comparison. Any failure is a replay or an invalid signature; the caller
 * maps them to the 401 envelope.
 */
export async function verifyDistributorSignature(
  parts: HmacRequestParts,
  nonceStore: NonceStore,
  now: Date,
): Promise<void> {
  const ts = Number(parts.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now.getTime() / 1000 - ts) > HMAC_REPLAY_WINDOW_SECONDS) {
    throw new ReplayError('timestamp outside the 5-minute window');
  }
  if (await nonceStore.hasOrAdd(parts.nonce)) {
    throw new ReplayError('nonce already used');
  }
  const expected = computeHmac(parts.secret, parts.timestamp, parts.nonce, parts.body);
  const presented = Buffer.from(parts.signature, 'utf-8');
  const expectedBuf = Buffer.from(expected, 'utf-8');
  if (presented.length !== expectedBuf.length || !timingSafeEqual(presented, expectedBuf)) {
    throw new InvalidHmacError();
  }
}
