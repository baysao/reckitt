import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB, COLUMN_CRYPTO_KEYS, PLATFORM_DB } from '../../common/common.module';
import { ColumnCryptoKeys } from '../../common/crypto/column-crypto';
import { decryptColumn, encryptColumn, hmacBlindIndex, normalisePhone } from '../../common/crypto/column-crypto';
import { OtpInvalidError, generateOtp, hashOtp, verifyOtp } from '../../common/auth/otp';
import {
  KyselyDatabase,
  KyselyTx,
  platformOps,
  uuidv7,
  withTenantTransaction,
} from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';
import { forMembership } from '../ledger/accounts';
import { OtpExpiredError } from './shop-identity.service';
import { OTP_MAX_ATTEMPTS } from './shop-identity.service';

/**
 * The three linking routes and the rep activation flow (api.md section 2
 * and spec section 3): self-register, confirm with consent, and the
 * phone_hmac activation the rep drives at the counter. Consent is stored
 * as a consent_record row when a link lands; the brand never learns
 * whether an identity exists on another brand.
 *
 * The no-match flow is represented as a PENDING_LINK shop_membership (the
 * applied 0002 schema has no link_request table): the membership id is
 * the link_request_id and the api-facing status PENDING_REVIEW maps to
 * the stored PENDING_LINK.
 */

/** Thrown when the identity already has a usable membership in the brand. */
export class AlreadyLinkedError extends Error {
  constructor() {
    super('this shop is already linked to this brand');
    this.name = 'AlreadyLinkedError';
    return Object.assign(this, apiError(409, 'ALREADY_LINKED'));
  }
}

/** Thrown when a confirmation arrives without consent; refused before any write. */
export class ConsentRequiredError extends Error {
  constructor() {
    super('confirming a link requires consent: true');
    this.name = 'ConsentRequiredError';
    return Object.assign(this, apiError(422, 'CONSENT_REQUIRED'));
  }
}

/** Thrown when the rep activation lookup finds no shop for the phone. */
export class NoMatchError extends Error {
  constructor() {
    super('no shop in this brand matches this phone');
    this.name = 'NoMatchError';
    return Object.assign(this, apiError(404, 'NO_MATCH'));
  }
}

/** Thrown when the rep activates a shop that is already active. */
export class AlreadyActiveError extends Error {
  constructor() {
    super('this shop is already active');
    this.name = 'AlreadyActiveError';
    return Object.assign(this, apiError(409, 'ALREADY_ACTIVE'));
  }
}

/** The terms version recorded on every link consent. */
export const LINK_TERMS_VERSION = 'v1';

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

async function selectOneRow(trx: KyselyTx, query: CompiledQuery): Promise<RawRow | undefined> {
  return (await selectRows(trx, query))[0];
}

/* ------------------------------------------------------------------ */
/* Pure decision cores                                                 */
/* ------------------------------------------------------------------ */

/** Consent is checked before anything else; anything but literal true refuses. */
export function assertLinkConsent(consent: unknown): void {
  if (consent !== true) {
    throw new ConsentRequiredError();
  }
}

export interface LinkChallenge {
  readonly code_hash: string;
  readonly expires_at: Date | string;
  readonly consumed_at: Date | string | null;
  readonly attempts: number;
}

/**
 * The code half of the confirmation: no challenge, a used one or a wrong
 * code is OTP_INVALID, an old one is OTP_EXPIRED, and five wrong codes
 * lock. Throws before the caller writes anything.
 */
export async function verifyLinkCode(challenge: LinkChallenge | undefined, code: string, now: Date): Promise<void> {
  if (!challenge || challenge.consumed_at !== null) {
    throw new OtpInvalidError('no open one-time code exists for this link');
  }
  if (new Date(challenge.expires_at).getTime() <= now.getTime()) {
    throw new OtpExpiredError();
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw new OtpInvalidError('too many wrong one-time codes for this link');
  }
  await verifyOtp(challenge.code_hash, code);
}

/** Masks a phone for display: country prefix and last three digits only. */
export function maskPhone(e164: string): string {
  return `${e164.slice(0, 3)}${'*'.repeat(Math.max(e164.length - 6, 0))}${e164.slice(-3)}`;
}

/* ------------------------------------------------------------------ */
/* The service                                                         */
/* ------------------------------------------------------------------ */

@Injectable()
export class LinkingService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(PLATFORM_DB) private readonly platformDb: KyselyDatabase,
    @Inject(COLUMN_CRYPTO_KEYS) private readonly keys: ColumnCryptoKeys,
  ) {}

  /* ---------------------- self-register ---------------------- */

  /**
   * POST /v1/link/self-register: finds the brand by code (platform
   * table), then opens the PENDING_LINK membership. An existing usable
   * membership is ALREADY_LINKED with no detail about any other brand;
   * an open PENDING_LINK is returned as the same request again.
   */
  async selfRegister(identityId: string, command: { tenant_code: string; store_name: string; address?: string; distributor_customer_code?: string }): Promise<{ link_request_id: string; status: 'PENDING_REVIEW' }> {
    const tenant = await withTenantTransaction(this.db, null, async (trx) =>
      selectOneRow(trx, sql`select tenant_id, display_name from tenant where code = ${command.tenant_code}`.compile(trx)), { allowPlatformOps: true });
    if (!tenant) {
      throw Object.assign(new Error('no brand with this code'), apiError(404, 'NOT_FOUND'));
    }
    const tenantId = tenant.tenant_id as string;
    const membershipId = await withTenantTransaction(this.db, tenantId, async (trx) => {
      const existing = await selectOneRow(
        trx,
        sql`select membership_id, status from shop_membership where tenant_id = ${tenantId} and shop_identity_id = ${identityId}`.compile(trx),
      );
      if (existing) {
        if (existing.status === 'PENDING_LINK') {
          return existing.membership_id as string;
        }
        throw new AlreadyLinkedError();
      }
      const firstTier = await selectOneRow(trx, sql`select tiers from tenant_settings where tenant_id = ${tenantId}`.compile(trx));
      const tiers = (firstTier?.tiers as { code: string }[] | undefined) ?? [];
      const newId = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_membership (tenant_id, membership_id, shop_identity_id, shop_name, channel, outlet_type, current_tier, status, linked_via)
          values (${tenantId}, ${newId}, ${identityId}, ${command.store_name}, 'UNSPECIFIED', 'UNSPECIFIED', ${tiers[0]?.code ?? 'THANH_VIEN'}, 'PENDING_LINK', 'SELF_REGISTER')`.compile(trx),
      );
      await forMembership(trx, tenantId, newId);
      return newId;
    });
    return { link_request_id: membershipId, status: 'PENDING_REVIEW' };
  }

  /**
   * POST /v1/link/confirm: consent first (CONSENT_REQUIRED before any
   * write), then the one-time code against the identity's open LINK
   * challenge (OTP_INVALID / OTP_EXPIRED), then the membership goes
   * ACTIVE and the consent lands as a consent_record row.
   */
  async confirmLink(identityId: string, command: { link_request_id: string; code: string; consent: unknown }, now: Date): Promise<{ membership_id: string }> {
    assertLinkConsent(command.consent);
    const owned = await platformOps(this.db, this.platformDb, async (trx) => {
      return selectOneRow(
        trx,
        sql`select tenant_id from shop_membership where membership_id = ${command.link_request_id} and shop_identity_id = ${identityId}`.compile(trx),
      );
    }, {
      actorType: 'PLATFORM_JOB',
      actorId: 'identity.linking',
      action: 'identity.link.resolve',
      detail: { link_request_id: command.link_request_id },
    });
    if (!owned) {
      throw Object.assign(new Error('no such link request'), apiError(404, 'NOT_FOUND'));
    }
    const tenantId = owned.tenant_id as string;
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const membership = await selectOneRow(
        trx,
        sql`select membership_id, status from shop_membership where membership_id = ${command.link_request_id} and shop_identity_id = ${identityId}`.compile(trx),
      );
      if (!membership) {
        throw Object.assign(new Error('no such link request'), apiError(404, 'NOT_FOUND'));
      }
      if (membership.status === 'ACTIVE') {
        throw new AlreadyLinkedError();
      }
      const identity = await selectOneRow(trx, sql`select phone_hmac from shop_identity where shop_identity_id = ${identityId}`.compile(trx));
      const challenge = await selectOneRow(
        trx,
        sql`select otp_id, code_hash, expires_at, consumed_at, attempts from otp_challenge
            where phone_hmac = ${identity?.phone_hmac} and purpose = 'LINK' and consumed_at is null
            order by created_at desc limit 1`.compile(trx),
      );
      await verifyLinkCode(challenge as never, command.code, now);
      await trx.executeQuery(
        sql`update shop_membership set status = 'ACTIVE' where tenant_id = ${tenantId} and membership_id = ${command.link_request_id}`.compile(trx),
      );
      await trx.executeQuery(
        sql`insert into consent_record (tenant_id, consent_id, membership_id, purpose, terms_version, granted, otp_id)
          values (${tenantId}, ${uuidv7()}, ${command.link_request_id}, 'LINK', ${LINK_TERMS_VERSION}, true, ${challenge?.otp_id})`.compile(trx),
      );
      return { membership_id: command.link_request_id };
    });
  }

  /* --------------------- rep activation --------------------- */

  /**
   * GET /v1/field/activation/lookup (served by the field-sales module in
   * a later phase; the flow lives here): phone_hmac lookup in the brand's
   * shop list. No match opens a link request instead of leaking whether
   * the identity exists.
   */
  async lookupForActivation(tenantId: string, phone: string): Promise<{ matches: { candidate_id: string; store_name: string; address_masked: string | null }[] }> {
    const e164 = normalisePhone(phone);
    const phoneHmac = hmacBlindIndex(e164, this.keys.hmacKey, this.keys.keyVersion);
    const rows = await withTenantTransaction(this.db, tenantId, async (trx) => {
      const identity = await selectOneRow(trx, sql`select shop_identity_id from shop_identity where phone_hmac = ${phoneHmac}`.compile(trx));
      if (!identity) {
        return [];
      }
      return selectRows(
        trx,
        sql`select membership_id, shop_name from shop_membership
            where tenant_id = ${tenantId} and shop_identity_id = ${identity.shop_identity_id}`.compile(trx),
      );
    });
    return {
      matches: rows.map((row) => ({ candidate_id: row.membership_id as string, store_name: row.shop_name as string, address_masked: null })),
    };
  }

  /**
   * POST /v1/field/activation: the shop receives the one-time code; the
   * owner reads it to the rep. The SMS or ZNS delivery is the
   * notifications-phase seam.
   */
  async startRepActivation(tenantId: string, membershipId: string, now: Date): Promise<{ activation_id: string; otp_sent_to: string }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const membership = await selectOneRow(
        trx,
        sql`select status from shop_membership where tenant_id = ${tenantId} and membership_id = ${membershipId}`.compile(trx),
      );
      if (!membership) {
        throw Object.assign(new Error('no such membership'), apiError(404, 'NOT_FOUND'));
      }
      if (membership.status === 'ACTIVE') {
        throw new AlreadyActiveError();
      }
      const identity = await selectOneRow(
        trx,
        sql`select i.phone_hmac, i.phone_ciphertext, i.key_version from shop_membership m
            join shop_identity i on i.shop_identity_id = m.shop_identity_id
            where m.tenant_id = ${tenantId} and m.membership_id = ${membershipId}`.compile(trx),
      );
      if (!identity) {
        throw Object.assign(new Error('no such membership'), apiError(404, 'NOT_FOUND'));
      }
      const code = generateOtp();
      const codeHash = await hashOtp(code);
      const activationId = uuidv7();
      await trx.executeQuery(
        sql`insert into otp_challenge (otp_id, phone_hmac, device_id, purpose, code_hash, expires_at)
          values (${activationId}, ${identity.phone_hmac}, null, 'REP_ACTIVATION', ${codeHash}, ${new Date(now.getTime() + 5 * 60 * 1000)})`.compile(trx),
      );
      const phone = decryptColumn(identity.phone_ciphertext as Buffer, (version) => (version === this.keys.keyVersion ? this.keys.masterKey : undefined)).plaintext;
      return { activation_id: activationId, otp_sent_to: maskPhone(phone) };
    });
  }

  /**
   * POST /v1/field/activation/{id}/confirm: the rep submits the code the
   * owner read out. The membership goes ACTIVE and the consent is
   * recorded with the activation as evidence.
   */
  async confirmRepActivation(tenantId: string, activationId: string, code: string, now: Date): Promise<{ membership_id: string }> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const challenge = await selectOneRow(
        trx,
        sql`select code_hash, expires_at, consumed_at, attempts, phone_hmac from otp_challenge where otp_id = ${activationId} and purpose = 'REP_ACTIVATION'`.compile(trx),
      );
      await verifyLinkCode(challenge as never, code, now);
      const identity = await selectOneRow(
        trx,
        sql`select shop_identity_id from shop_identity where phone_hmac = ${challenge?.phone_hmac}`.compile(trx),
      );
      const membership = identity
        ? await selectOneRow(
            trx,
            sql`select membership_id, status from shop_membership where tenant_id = ${tenantId} and shop_identity_id = ${identity.shop_identity_id}`.compile(trx),
          )
        : undefined;
      if (!membership) {
        throw Object.assign(new Error('no membership matches this activation'), apiError(404, 'NOT_FOUND'));
      }
      await trx.executeQuery(
        sql`update otp_challenge set consumed_at = ${now} where otp_id = ${activationId}`.compile(trx),
      );
      await trx.executeQuery(
        sql`update shop_membership set status = 'ACTIVE' where tenant_id = ${tenantId} and membership_id = ${membership.membership_id}`.compile(trx),
      );
      await trx.executeQuery(
        sql`insert into consent_record (tenant_id, consent_id, membership_id, purpose, terms_version, granted, otp_id)
          values (${tenantId}, ${uuidv7()}, ${membership.membership_id}, 'LINK', ${LINK_TERMS_VERSION}, true, ${activationId})`.compile(trx),
      );
      return { membership_id: membership.membership_id as string };
    });
  }

  /**
   * POST /v1/field/activation/no-match: opens a PENDING_LINK membership
   * for the brand to review. The identity row is created UNVERIFIED when
   * the phone is new; it becomes OTP_VERIFIED when the owner later logs
   * in with a one-time code.
   */
  async openNoMatchLinkRequest(tenantId: string, command: { phone: string; store_name: string; address?: string; photo_key?: string }): Promise<{ link_request_id: string; status: 'PENDING_REVIEW' }> {
    const e164 = normalisePhone(command.phone);
    const phoneHmac = hmacBlindIndex(e164, this.keys.hmacKey, this.keys.keyVersion);
    const membershipId = await withTenantTransaction(this.db, tenantId, async (trx) => {
      let identity = await selectOneRow(trx, sql`select shop_identity_id from shop_identity where phone_hmac = ${phoneHmac}`.compile(trx));
      if (!identity) {
        const identityId = uuidv7();
        const ciphertext = encryptColumn(e164, this.keys.masterKey, this.keys.keyVersion);
        await trx.executeQuery(
          sql`insert into shop_identity (shop_identity_id, phone_ciphertext, phone_hmac, key_version, verification_status, status)
            values (${identityId}, ${ciphertext}, ${phoneHmac}, ${this.keys.keyVersion}, 'UNVERIFIED', 'ACTIVE')`.compile(trx),
        );
        identity = { shop_identity_id: identityId };
      }
      const existing = await selectOneRow(
        trx,
        sql`select membership_id, status from shop_membership where tenant_id = ${tenantId} and shop_identity_id = ${identity.shop_identity_id}`.compile(trx),
      );
      if (existing) {
        if (existing.status === 'PENDING_LINK') {
          return existing.membership_id as string;
        }
        throw new AlreadyLinkedError();
      }
      const firstTier = await selectOneRow(trx, sql`select tiers from tenant_settings where tenant_id = ${tenantId}`.compile(trx));
      const tiers = (firstTier?.tiers as { code: string }[] | undefined) ?? [];
      const newId = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_membership (tenant_id, membership_id, shop_identity_id, shop_name, channel, outlet_type, current_tier, status, linked_via)
          values (${tenantId}, ${newId}, ${identity.shop_identity_id}, ${command.store_name}, 'UNSPECIFIED', 'UNSPECIFIED', ${tiers[0]?.code ?? 'THANH_VIEN'}, 'PENDING_LINK', 'REP_ACTIVATION')`.compile(trx),
      );
      await forMembership(trx, tenantId, newId);
      return newId;
    });
    return { link_request_id: membershipId, status: 'PENDING_REVIEW' };
  }
}
