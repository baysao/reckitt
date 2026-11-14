import { describe, expect, it } from 'vitest';
import {
  createPlatformPool,
  KyselyDatabase,
  kyselyExecutor,
  MissingTenantError,
  platformAuditStatement,
  platformOps,
  ParameterizedStatement,
  PlatformAudit,
  PlatformPoolConfigError,
  tenantSetStatement,
  TransactionExecutor,
  uuidv7,
  withTenantTransaction,
  withTenantTransactionOn,
} from '../../src/common/tenancy/tenant-context';
import { CompiledQuery, Kysely } from 'kysely';

interface RecordedQuery {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

function recordingTrx(): { trx: any; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];
  const trx = {
    executeQuery: async (query: { sql: string; parameters: readonly unknown[] }) => {
      queries.push({ sql: query.sql, parameters: [...query.parameters] });
      return { rows: [] };
    },
  };
  return { trx, queries };
}

function recordingExecutor(): {
  executor: TransactionExecutor;
  queries: RecordedQuery[];
  state: { openCount: number; committed: boolean; rolledBack: boolean };
} {
  const { trx, queries } = recordingTrx();
  const state = { openCount: 0, committed: false, rolledBack: false };
  const executor: TransactionExecutor = {
    open: async (fn) => {
      state.openCount += 1;
      try {
        const result = await fn(trx);
        state.committed = true;
        return result;
      } catch (error) {
        state.rolledBack = true;
        throw error;
      }
    },
  };
  return { executor, queries, state };
}

function stubDb(trx: any): KyselyDatabase {
  return {
    transaction: () => ({
      execute: async (cb: (t: any) => Promise<unknown>) => cb(trx),
    }),
  } as unknown as KyselyDatabase;
}

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('withTenantTransactionOn', () => {
  it('binds the tenant on the open transaction before fn runs', async () => {
    const { executor, queries, state } = recordingExecutor();
    const result = await withTenantTransactionOn(executor, 'tenant-1', async (trx) => {
      await trx.executeQuery(CompiledQuery.raw('select 1', []));
      return 'work-done';
    });

    expect(result).toBe('work-done');
    expect(state.openCount).toBe(1);
    expect(state.committed).toBe(true);
    expect(queries[0]).toEqual({
      sql: "select set_config('app.tenant_id', $1, true)",
      parameters: ['tenant-1'],
    });
    expect(queries[1]).toEqual({ sql: 'select 1', parameters: [] });
  });

  it('refuses a tenant-less transaction before any transaction opens', async () => {
    const { executor, state } = recordingExecutor();

    await expect(withTenantTransactionOn(executor, null, async () => 'never')).rejects.toThrow(
      MissingTenantError,
    );
    expect(state.openCount).toBe(0);
  });

  it('treats a blank tenant as missing', async () => {
    const { executor, state } = recordingExecutor();

    await expect(withTenantTransactionOn(executor, '   ', async () => 'never')).rejects.toThrow(
      MissingTenantError,
    );
    expect(state.openCount).toBe(0);
  });

  it('opens a tenant-less transaction when allowPlatformOps is set', async () => {
    const { executor, queries, state } = recordingExecutor();

    const result = await withTenantTransactionOn(executor, null, async () => 'platform-work', {
      allowPlatformOps: true,
    });

    expect(result).toBe('platform-work');
    expect(state.openCount).toBe(1);
    expect(queries).toEqual([]);
    expect(state.committed).toBe(true);
  });

  it('propagates the failure so the real transaction rolls back', async () => {
    const { executor, queries, state } = recordingExecutor();
    const failure = new Error('rule engine exploded');

    await expect(
      withTenantTransactionOn(executor, 'tenant-1', async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(state.rolledBack).toBe(true);
    expect(queries).toEqual([
      { sql: "select set_config('app.tenant_id', $1, true)", parameters: ['tenant-1'] },
    ]);
  });
});

describe('withTenantTransaction', () => {
  it('opens the real executor path against a stub database', async () => {
    const { trx, queries } = recordingTrx();
    const db = stubDb(trx);

    const result = await withTenantTransaction(db, 'tenant-2', async () => 'ok');

    expect(result).toBe('ok');
    expect(queries).toEqual([
      { sql: "select set_config('app.tenant_id', $1, true)", parameters: ['tenant-2'] },
    ]);
  });

  it('allows a tenant-less transaction only through the platform escape hatch', async () => {
    const { trx, queries } = recordingTrx();
    const db = stubDb(trx);

    const result = await withTenantTransaction(db, null, async () => 'login-tables', {
      allowPlatformOps: true,
    });

    expect(result).toBe('login-tables');
    expect(queries).toEqual([]);
  });
});

describe('platformOps', () => {
  const audit: PlatformAudit = {
    actorType: 'PLATFORM_JOB',
    actorId: 'split-job',
    action: 'file.split',
    tenantIds: ['11111111-1111-4111-8111-111111111111'],
    detail: { fileId: 'file-9' },
  };

  function stubbedPools(): {
    appDb: KyselyDatabase;
    platformDb: KyselyDatabase;
    platformQueries: RecordedQuery[];
    appOpened: { count: number };
  } {
    const app = recordingTrx();
    const platform = recordingTrx();
    const appOpened = { count: 0 };
    const appDb = {
      transaction: () => ({
        execute: async (cb: (t: any) => Promise<unknown>) => {
          appOpened.count += 1;
          return cb(app.trx);
        },
      }),
    } as unknown as KyselyDatabase;
    const platformDb = stubDb(platform.trx);
    return { appDb, platformDb, platformQueries: platform.queries, appOpened };
  }

  it('runs the work and the audit insert on the platform pool transaction', async () => {
    const { appDb, platformDb, platformQueries, appOpened } = stubbedPools();

    const result = await platformOps(appDb, platformDb, async (trx) => {
      await trx.executeQuery(CompiledQuery.raw('select 1', []));
      return 42;
    }, audit);

    expect(result).toBe(42);
    expect(appOpened.count).toBe(0);
    expect(platformQueries).toHaveLength(2);
    expect(platformQueries[0]).toEqual({ sql: 'select 1', parameters: [] });
    expect(platformQueries[1].sql).toBe(
      'insert into platform_audit_record (audit_id, actor_type, actor_id, action, tenant_ids, detail) values ($1, $2, $3, $4, $5, $6::jsonb)',
    );
    expect(platformQueries[1].parameters[0]).toMatch(UUID_V7);
    expect(platformQueries[1].parameters.slice(1)).toEqual([
      'PLATFORM_JOB',
      'split-job',
      'file.split',
      ['11111111-1111-4111-8111-111111111111'],
      JSON.stringify({ fileId: 'file-9' }),
    ]);
  });

  it('writes no audit record when the work fails', async () => {
    const { appDb, platformDb, platformQueries } = stubbedPools();

    await expect(
      platformOps(appDb, platformDb, async () => {
        throw new Error('split failed');
      }, audit),
    ).rejects.toThrow('split failed');

    expect(platformQueries.filter((q) => q.sql.startsWith('insert'))).toEqual([]);
  });
});

describe('statement builders', () => {
  it('compiles the tenant bind with the value as a parameter, never inline', () => {
    const statement: ParameterizedStatement = tenantSetStatement('tenant-abc');
    expect(statement.sql).toBe("select set_config('app.tenant_id', $1, true)");
    expect(statement.parameters).toEqual(['tenant-abc']);
  });

  it('compiles the audit insert with a uuidv7 audit id', () => {
    const auditId = uuidv7();
    const statement = platformAuditStatement(
      { actorType: 'PLATFORM_OPERATOR', actorId: 'op-7', action: 'tenant.suspend', detail: {} },
      auditId,
    );
    expect(statement.sql).toBe(
      'insert into platform_audit_record (audit_id, actor_type, actor_id, action, tenant_ids, detail) values ($1, $2, $3, $4, $5, $6::jsonb)',
    );
    expect(statement.parameters[0]).toBe(auditId);
    expect(statement.parameters[4]).toEqual([]);
  });
});

describe('uuidv7', () => {
  it('produces RFC 9562 v7 ids with distinct values', () => {
    const first = uuidv7();
    const second = uuidv7();
    expect(first).toMatch(UUID_V7);
    expect(second).toMatch(UUID_V7);
    expect(first).not.toBe(second);
  });
});

describe('kyselyExecutor', () => {
  it('opens a Kysely transaction and hands fn the trx', async () => {
    const { trx } = recordingTrx();
    const db = stubDb(trx);
    const executor = kyselyExecutor(db);

    await expect(executor.open(async (opened) => opened)).resolves.toBe(trx);
  });
});

describe('createPlatformPool', () => {
  it('refuses to build the pool without PLATFORM_DATABASE_URL', () => {
    expect(() => createPlatformPool({})).toThrow(PlatformPoolConfigError);
    expect(() => createPlatformPool({ PLATFORM_DATABASE_URL: '' })).toThrow(PlatformPoolConfigError);
  });

  it('builds a Kysely instance over the platform_ops connection string', () => {
    const db = createPlatformPool({ PLATFORM_DATABASE_URL: 'postgresql://platform_ops:x@localhost:5432/loyalty' });
    expect(db).toBeInstanceOf(Kysely);
  });
});
