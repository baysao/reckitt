import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { sql } from 'kysely';
import { hashOtp } from '../../src/common/auth/otp';
import { signAccessToken } from '../../src/common/auth/tokens';
import { APP_DB, COLUMN_CRYPTO_KEYS, PLATFORM_DB } from '../../src/common/common.module';
import { ColumnCryptoKeys, hmacBlindIndex, normalisePhone } from '../../src/common/crypto/column-crypto';
import {
  KyselyDatabase,
  KyselyTx,
  withTenantTransaction,
  uuidv7,
} from '../../src/common/tenancy/tenant-context';
import { modulesForRunMode } from '../../src/run-modes';
import { resolveJwtSecret } from '../../src/modules/shared/api-boundary';
import { loadDotEnv } from './env';

/** A raw result row, as every service's selectOneRow helper reads them. */
type RawRowLike = { readonly [column: string]: unknown };

/**
 * The e2e harness (plan 01-04 Task 3, the pattern every suite reuses):
 * boot the REAL api graph in-process with the real .env, then drive it
 * through supertest exactly the way a client does.
 *
 *   const ctx = await bootApi();
 *   await request(ctx.http).get('/v1/shops').set('Authorization', `Bearer ${token}`);
 *   await ctx.close();
 *
 * bootApi compiles modulesForRunMode('api') (the same DynamicModule
 * main.ts boots: CommonModule plus Health, Tenancy, Identity, MasterData
 * and Audit) with Test.createTestingModule, applies the v1 global prefix
 * main.ts sets, and serves app.getHttpServer() without binding a port.
 * The database is the compose stack's postgres, Redis the compose redis;
 * test/global-setup.ts has seeded tenants A and B before any suite runs.
 *
 * Tokens: staff and shop access tokens are minted with signAccessToken
 * under the real JWT_SECRET, the same compromise scripts/seed.ts
 * documents (a real staff login needs the TOTP second factor and the
 * admin app does not exist yet). Isolation is still exercised for real:
 * the claims only say WHO calls, and every cross-tenant refusal comes
 * from row level security plus the service guards.
 */

export interface StaffTokenInput {
  readonly tenantId: string;
  readonly staffUserId: string;
  readonly roles: readonly string[];
}

export interface ShopTokenInput {
  readonly tenantId: string;
  readonly shopIdentityId: string;
  readonly membershipId: string;
}

export interface E2EApp {
  readonly app: INestApplication;
  /** The http server supertest drives (no port bound). */
  readonly http: ReturnType<INestApplication['getHttpServer']>;
  readonly config: ConfigService;
  readonly keys: ColumnCryptoKeys;
  readonly db: KyselyDatabase;
  readonly platformDb: KyselyDatabase;
  readonly staffToken: (input: StaffTokenInput) => Promise<string>;
  readonly shopToken: (input: ShopTokenInput) => Promise<string>;
  readonly operatorToken: (staffUserId: string) => Promise<string>;
  readonly close: () => Promise<void>;
}

export async function bootApi(): Promise<E2EApp> {
  loadDotEnv();
  // modulesForRunMode('api') returns the DynamicModule whose .module is
  // AppModule and whose imports are CommonModule plus the feature modules,
  // exactly what main.ts boots in api mode.
  const moduleRef = await Test.createTestingModule({ imports: [modulesForRunMode('api')] }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('v1');
  await app.init();

  const config = app.get(ConfigService);
  const db = app.get<KyselyDatabase>(APP_DB);
  const platformDb = app.get<KyselyDatabase>(PLATFORM_DB);
  const keys = app.get<ColumnCryptoKeys>(COLUMN_CRYPTO_KEYS);
  const jwtSecret = resolveJwtSecret(config);

  return {
    app,
    http: app.getHttpServer(),
    config,
    keys,
    db,
    platformDb,
    staffToken: (input) => signAccessToken({ kind: 'staff', staffUserId: input.staffUserId, tenantId: input.tenantId, roles: input.roles }, jwtSecret),
    shopToken: (input) => signAccessToken({ kind: 'shop', shopIdentityId: input.shopIdentityId, tenantId: input.tenantId, membershipId: input.membershipId }, jwtSecret),
    operatorToken: (staffUserId) => signAccessToken({ kind: 'staff', staffUserId, tenantId: '', roles: ['PLATFORM_OPERATOR'] }, jwtSecret),
    close: async () => {
      await app.close();
      await db.destroy();
      await platformDb.destroy();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

/**
 * A fresh short id for unique fixture keys (emails, codes, skus). The
 * random tail of uuidv7, not the time-ordered head: the head repeats for
 * ids minted within the same millisecond, which collides on the globally
 * unique staff_user.email.
 */
export function uniqueRun(): string {
  return uuidv7().slice(24).replace(/-/g, '');
}

/** A unique E.164 phone per fixture; normalisePhone accepts +84 followed by 8 to 14 digits. */
export function uniquePhone(): string {
  return `+8490${Math.floor(Math.random() * 1e8).toString().padStart(8, '0')}`;
}

export interface ChallengeInput {
  readonly phone: string;
  readonly purpose?: 'LOGIN' | 'LINK' | 'PIN_RESET';
  readonly code?: string;
  readonly expiresInMs?: number;
}

/**
 * Inserts an otp_challenge row with a KNOWN code (default 123456) so a
 * verify call needs no SMS adapter. This is the documented phase 1
 * pattern: the delivery adapter is a later-phase seam, the challenge
 * machinery is real, and the suites verify against the stored argon2
 * hash like the API does.
 */
export async function insertKnownCodeChallenge(ctx: E2EApp, input: ChallengeInput): Promise<string> {
  const otpId = uuidv7();
  const code = input.code ?? '123456';
  const codeHash = await hashOtp(code);
  const phoneHmac = hmacBlindIndex(normalisePhone(input.phone), ctx.keys.hmacKey, ctx.keys.keyVersion);
  const expiresAt = new Date(Date.now() + (input.expiresInMs ?? 5 * 60 * 1000));
  await withTenantTransaction(ctx.db, null, async (trx: KyselyTx) => {
    await trx.executeQuery(
      sql`insert into otp_challenge (otp_id, phone_hmac, device_id, purpose, code_hash, expires_at)
          values (${otpId}, ${phoneHmac}, null, ${input.purpose ?? 'LOGIN'}, ${codeHash}, ${expiresAt})`.compile(trx),
    );
  }, { allowPlatformOps: true });
  return otpId;
}

/** The membership and identity ids a phone holds in a tenant, if any. */
export async function membershipByPhone(ctx: E2EApp, tenantId: string, phone: string): Promise<{ membership_id: string; shop_identity_id: string; status: string } | undefined> {
  const phoneHmac = hmacBlindIndex(normalisePhone(phone), ctx.keys.hmacKey, ctx.keys.keyVersion);
  return withTenantTransaction(ctx.db, tenantId, async (trx: KyselyTx) => {
    const result = await trx.executeQuery(
      sql`select m.membership_id, m.shop_identity_id, m.status from shop_membership m
          join shop_identity i on i.shop_identity_id = m.shop_identity_id
          where m.tenant_id = ${tenantId} and i.phone_hmac = ${phoneHmac}
          limit 1`.compile(trx),
    );
    const row = result.rows[0] as RawRowLike | undefined;
    return row ? { membership_id: row.membership_id as string, shop_identity_id: row.shop_identity_id as string, status: row.status as string } : undefined;
  });
}

/** Count of audit_record rows for a tenant, optionally by action. */
export async function auditCount(ctx: E2EApp, tenantId: string, action?: string): Promise<number> {
  return withTenantTransaction(ctx.db, tenantId, async (trx: KyselyTx) => {
    const result = await trx.executeQuery(
      action
        ? sql`select count(*)::int as count from audit_record where tenant_id = ${tenantId} and action = ${action}`.compile(trx)
        : sql`select count(*)::int as count from audit_record where tenant_id = ${tenantId}`.compile(trx),
    );
    return (result.rows[0] as RawRowLike).count as number;
  });
}

/** The pin_failed_count and pin_locked_until columns of one shop identity (direct row read). */
export async function pinLockState(ctx: E2EApp, shopIdentityId: string): Promise<{ failed_count: number; locked_until: string | null }> {
  return withTenantTransaction(ctx.db, null, async (trx: KyselyTx) => {
    const result = await trx.executeQuery(
      sql`select pin_failed_count, pin_locked_until from shop_identity where shop_identity_id = ${shopIdentityId}`.compile(trx),
    );
    const row = result.rows[0] as RawRowLike;
    return {
      failed_count: row.pin_failed_count as number,
      locked_until: row.pin_locked_until ? new Date(row.pin_locked_until as string).toISOString() : null,
    };
  }, { allowPlatformOps: true });
}

/** The api.md error envelope, as the shared filter writes it. */
export interface ApiEnvelope {
  readonly code?: string;
  readonly message?: string;
  readonly details?: readonly { readonly field: string; readonly issue: string }[];
  readonly request_id?: string;
}

export function asEnvelope(body: unknown): ApiEnvelope {
  return body as ApiEnvelope;
}
