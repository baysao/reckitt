import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

/**
 * Access token claims. The shop token carries the brand the token is scoped
 * to and never lists the other brands the shop belongs to (api.md section
 * 2); brand switching exchanges the token through /v1/session/switch, which
 * issues a new shop-scoped token for the chosen membership.
 */
export interface ShopAccessTokenClaims {
  readonly kind: 'shop';
  readonly shopIdentityId: string;
  readonly tenantId: string;
  readonly membershipId: string;
}

export interface StaffAccessTokenClaims {
  readonly kind: 'staff';
  readonly staffUserId: string;
  readonly tenantId: string;
  readonly roles: readonly string[];
}

export type AccessTokenClaims = ShopAccessTokenClaims | StaffAccessTokenClaims;

/** Access tokens live 15 minutes (spec section 12). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Thrown when an access token is missing, malformed, wrongly signed or expired. */
export class AccessTokenInvalidError extends Error {
  constructor(message = 'access token is invalid or expired') {
    super(message);
    this.name = 'AccessTokenInvalidError';
  }
}

/** Signs an access token: HS256, 15 minutes, with the claims as the payload. */
export async function signAccessToken(claims: AccessTokenClaims, secret: string): Promise<string> {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(new TextEncoder().encode(secret));
}

/** Verifies an access token and returns its typed claims, or throws AccessTokenInvalidError. */
export async function verifyAccessToken(token: string, secret: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
    if (payload.kind !== 'shop' && payload.kind !== 'staff') {
      throw new AccessTokenInvalidError('unknown token kind');
    }
    return payload as unknown as AccessTokenClaims;
  } catch (error) {
    if (error instanceof AccessTokenInvalidError) {
      throw error;
    }
    throw new AccessTokenInvalidError();
  }
}

/**
 * Refresh tokens: opaque, valid 30 days, bound to one device, rotated on
 * every use. Only the SHA-256 hash is stored (schema.md refresh_token
 * .token_hash bytea); presenting a hash that is not the latest of its
 * family is reuse and revokes the family.
 */
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export type RefreshSubjectType = 'SHOP' | 'STAFF' | 'DISTRIBUTOR';

/** The stored record, as the refresh_token table row reads. */
export interface RefreshTokenRecord {
  readonly tokenHash: string;
  readonly subjectType: RefreshSubjectType;
  readonly subjectId: string;
  readonly deviceId: string;
  readonly familyId: string;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

/** Generates a fresh opaque refresh token plus its stored hash and record fields. */
export function newRefreshToken(
  subjectType: RefreshSubjectType,
  subjectId: string,
  deviceId: string,
  familyId: string,
  now: Date,
): { token: string; record: RefreshTokenRecord } {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    record: {
      tokenHash: hashRefreshToken(token),
      subjectType,
      subjectId,
      deviceId,
      familyId,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      revokedAt: null,
    },
  };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token, 'utf-8').digest('hex');
}

/**
 * What the caller must do after evaluateRefresh. rotate: store the new
 * record (same family, new hash, old record revoked). revokeFamily: a
 * rotated token was reused, so every token of the family must be revoked
 * and the device's session ends. reject: the presented token is simply
 * invalid (expired, unknown hash).
 */
export type RefreshOutcome =
  | { readonly action: 'rotate'; readonly record: RefreshTokenRecord }
  | { readonly action: 'revokeFamily'; readonly familyId: string; readonly deviceId: string }
  | { readonly action: 'reject' };

/**
 * Pure refresh decision. The store lookup and the writes stay with the
 * caller (identity module); the rotation and reuse rules live here,
 * exactly once.
 */
export function evaluateRefresh(
  presentedToken: string,
  deviceId: string,
  stored: RefreshTokenRecord | undefined,
  now: Date,
): RefreshOutcome {
  if (!stored) {
    return { action: 'reject' };
  }
  const presentedHash = hashRefreshToken(presentedToken);
  if (presentedHash !== stored.tokenHash) {
    return { action: 'reject' };
  }
  if (stored.deviceId !== deviceId) {
    return { action: 'reject' };
  }
  if (stored.revokedAt !== null) {
    // Reuse of a rotated token: the family is compromised, revoke it.
    return { action: 'revokeFamily', familyId: stored.familyId, deviceId: stored.deviceId };
  }
  if (stored.expiresAt.getTime() <= now.getTime()) {
    return { action: 'reject' };
  }
  const fresh = newRefreshToken(stored.subjectType, stored.subjectId, stored.deviceId, stored.familyId, now);
  return { action: 'rotate', record: { ...fresh.record, tokenHash: fresh.record.tokenHash } };
}
