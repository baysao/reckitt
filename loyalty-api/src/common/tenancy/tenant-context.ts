import { randomBytes } from 'node:crypto';
import {
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresDialect,
  PostgresIntrospector,
  PostgresQueryCompiler,
  sql,
  Transaction,
} from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';

/**
 * Typed database handles. The generated schema types arrive with
 * migrations 0002 and later; until then the handles are untyped on purpose
 * so every call site already compiles against the final shape.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- untyped handles are the binding contract until migrations 0002+ ship the generated schema types */
export type KyselyDatabase = Kysely<any>;
export type KyselyTx = Transaction<any>;
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Thrown when a transaction is opened without a tenant outside
 * platformOps(...). Every tenant table has a FORCE row level security
 * policy keyed on current_setting('app.tenant_id', true), so a tenant-less
 * transaction would silently return zero rows; the helper refuses instead.
 */
export class MissingTenantError extends Error {
  constructor(message = 'a transaction without a tenant is refused: pass the tenant from the authenticated token or the job, or use platformOps(...) for platform work') {
    super(message);
    this.name = 'MissingTenantError';
  }
}

/** Thrown when the platform_ops pool cannot be built from the environment. */
export class PlatformPoolConfigError extends Error {
  constructor(message = 'PLATFORM_DATABASE_URL is missing: the platform_ops pool cannot be built without it') {
    super(message);
    this.name = 'PlatformPoolConfigError';
  }
}

/** A raw SQL statement with its bind parameters, ready to run on a transaction. */
export interface ParameterizedStatement {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

/**
 * Seam for opening transactions. The production executor wraps a Kysely
 * instance; tests inject a recorder so the tenant-set and refusal logic is
 * verified without a database.
 */
export interface TransactionExecutor {
  open<R>(fn: (trx: KyselyTx) => Promise<R>): Promise<R>;
}

export function kyselyExecutor(db: KyselyDatabase): TransactionExecutor {
  return {
    open: <R>(fn: (trx: KyselyTx) => Promise<R>): Promise<R> => db.transaction().execute(fn),
  };
}

/**
 * Compile-only Kysely for turning the sql template into Postgres text plus
 * $n parameters. It never connects: the DummyDriver is only consulted if a
 * compiled statement were executed against it, which never happens here.
 */
const compileOnlyDb = new Kysely<Record<string, never>>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

/**
 * The tenant bind for the open transaction. SET LOCAL cannot take a bind
 * parameter, hence set_config with is_local=true: the value lives until
 * commit or rollback and never leaks past the transaction.
 */
export function tenantSetStatement(tenantId: string): ParameterizedStatement {
  return sql`select set_config('app.tenant_id', ${tenantId}, true)`.compile(compileOnlyDb);
}

export interface PlatformAudit {
  readonly actorType: 'PLATFORM_OPERATOR' | 'PLATFORM_JOB';
  readonly actorId: string;
  readonly action: string;
  readonly tenantIds?: readonly string[];
  readonly detail: Record<string, unknown>;
}

export function platformAuditStatement(audit: PlatformAudit, auditId: string): ParameterizedStatement {
  return sql`insert into platform_audit_record (audit_id, actor_type, actor_id, action, tenant_ids, detail) values (${auditId}, ${audit.actorType}, ${audit.actorId}, ${audit.action}, ${audit.tenantIds ?? []}, ${JSON.stringify(audit.detail)}::jsonb)`.compile(compileOnlyDb);
}

/**
 * One audit_record row (0002, append-only) for a tenant-scoped admin
 * mutation, written on the SAME transaction as the change it describes so
 * a rollback takes the audit row with it. Added in 01-03: the tenancy and
 * identity modules both audit through this builder instead of inlining
 * their own insert statements.
 */
export interface TenantAudit {
  readonly tenantId: string;
  readonly actorId: string;
  readonly action: string;
  readonly subjectType: string;
  readonly subjectId: string;
  readonly detail: Record<string, unknown>;
}

export function tenantAuditStatement(audit: TenantAudit, auditId: string): ParameterizedStatement {
  return sql`insert into audit_record (tenant_id, audit_id, actor_id, action, subject_type, subject_id, detail) values (${audit.tenantId}, ${auditId}, ${audit.actorId}, ${audit.action}, ${audit.subjectType}, ${audit.subjectId}, ${JSON.stringify(audit.detail)}::jsonb)`.compile(compileOnlyDb);
}

/**
 * Writes one tenant audit row on the open transaction. The transaction
 * must already carry the tenant (withTenantTransaction), which is where
 * the audit_record row level security policy reads app.tenant_id from.
 */
export async function writeTenantAudit(trx: KyselyTx, audit: TenantAudit): Promise<void> {
  await runStatement(trx, tenantAuditStatement(audit, uuidv7()));
}

async function runStatement(trx: KyselyTx, statement: ParameterizedStatement): Promise<void> {
  await trx.executeQuery(CompiledQuery.raw(statement.sql, [...statement.parameters]));
}

/**
 * Pure core behind withTenantTransaction and platformOps. The refusal rule
 * lives here, exactly once: a transaction without a tenant is refused unless
 * the caller explicitly allowed it (platform tables carry no row level
 * security, and platformOps opens its own tenant-less transaction). The
 * executor seam keeps this testable without a database.
 */
export async function withTenantTransactionOn<T>(
  executor: TransactionExecutor,
  tenantId: string | null,
  fn: (trx: KyselyTx) => Promise<T>,
  opts?: { allowPlatformOps?: boolean },
): Promise<T> {
  if (tenantId === null || tenantId.trim() === '') {
    if (!opts?.allowPlatformOps) {
      throw new MissingTenantError();
    }
  }
  return executor.open(async (trx) => {
    if (tenantId !== null && tenantId.trim() !== '') {
      await runStatement(trx, tenantSetStatement(tenantId));
    }
    return fn(trx);
  });
}

/**
 * The only way to open a database transaction on the application pool.
 * With a tenant: binds app.tenant_id for the transaction, then runs fn on
 * it. With tenantId null: refused with MissingTenantError unless opts
 * allows platform work (platform tables carry no row level security; a
 * phone login opens its transaction before any tenant is known).
 */
export function withTenantTransaction<T>(db: KyselyDatabase, tenantId: string, fn: (trx: KyselyTx) => Promise<T>): Promise<T>;
export function withTenantTransaction<T>(db: KyselyDatabase, tenantId: null, fn: (trx: KyselyTx) => Promise<T>, opts: { allowPlatformOps: true }): Promise<T>;
export function withTenantTransaction<T>(db: KyselyDatabase, tenantId: string | null, fn: (trx: KyselyTx) => Promise<T>, opts?: { allowPlatformOps?: boolean }): Promise<T> {
  return withTenantTransactionOn(kyselyExecutor(db), tenantId, fn, opts);
}

/**
 * Platform work on the second pool, logged in as platform_ops with its own
 * credentials. The transaction runs on platformDb (no tenant required); the
 * audit record is written in the SAME transaction as fn's work, so a
 * failed fn rolls the audit back with it and no platformOps call can
 * skip its audit row. The app role is never a member of platform_ops, so
 * no SET ROLE path reaches this pool from the application pool.
 *
 * The db parameter is the application pool handle, kept for signature
 * stability; the transaction and the audit row live on platformDb.
 */
export function platformOps<T>(
  db: KyselyDatabase,
  platformDb: KyselyDatabase,
  fn: (trx: KyselyTx) => Promise<T>,
  audit: PlatformAudit,
): Promise<T> {
  return withTenantTransactionOn(kyselyExecutor(platformDb), null, async (trx) => {
    const result = await fn(trx);
    await runStatement(trx, platformAuditStatement(audit, uuidv7()));
    return result;
  }, { allowPlatformOps: true });
}

/**
 * Builds the platform_ops pool from PLATFORM_DATABASE_URL. Its role has
 * BYPASSRLS and no tenant scoping; it exists for named platform jobs and
 * operator tooling only, and the migration grants app no membership of it,
 * so it is never reachable via SET ROLE from the application pool.
 */
export function createPlatformPool(env: Record<string, string | undefined>): KyselyDatabase {
  const url = env.PLATFORM_DATABASE_URL;
  if (!url) {
    throw new PlatformPoolConfigError();
  }
  return new Kysely<Record<string, never>>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString: url }) }),
  });
}

/**
 * RFC 9562 UUIDv7, local helper (the pinned uuid versions in the tree do
 * not ship v7 and no new dependency is allowed). Time-ordered ids keep
 * btree inserts append-mostly; used for audit ids and later for row ids.
 */
export function uuidv7(): string {
  const ts = Date.now();
  const rand = randomBytes(10);
  const bytes = Buffer.alloc(16);
  bytes.writeUIntBE(ts, 0, 6);
  bytes[6] = 0x70 | (rand[0] & 0x0f);
  bytes[7] = rand[1];
  bytes[8] = 0x80 | (rand[2] & 0x3f);
  rand.copy(bytes, 9, 3);
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
