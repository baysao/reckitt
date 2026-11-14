import { describe, expect, it } from 'vitest';
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { ensureAccount, forCampaign, forMembership, forProvider, forTenant } from '../../src/modules/ledger/accounts';
import { KyselyTx } from '../../src/common/tenancy/tenant-context';

/**
 * Provisioning unit tests over the recording executor seam: each helper
 * must issue exactly the insert statements its spec table row names, with
 * ON CONFLICT (tenant_id, account_type, owner_ref) DO NOTHING so a
 * repeated call inserts nothing (the UNIQUE constraint does the rest).
 */

interface RecordedQuery {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

const INSERT_PATTERN = /insert into ledger_account \(tenant_id, account_id, account_type, owner_ref\)/;
const CONFLICT_PATTERN = /on conflict \(tenant_id, account_type, owner_ref\) do nothing/;

/**
 * A compile-real, execute-recording transaction stub: the sql tag compiles
 * against a real Kysely (the sql compile path needs getExecutor), while
 * executeQuery records instead of touching a database.
 */
function recordingTrx(): { trx: KyselyTx; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];
  const db = new Kysely<Record<string, never>>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  db.executeQuery = async (compiled: any) => {
    queries.push({ sql: compiled.sql, parameters: [...compiled.parameters] });
    return { rows: [] };
  };
  return { trx: db as unknown as KyselyTx, queries };
}

describe('ensureAccount', () => {
  it('inserts one account with a uuidv7 id and the conflict-do-nothing clause', async () => {
    const { trx, queries } = recordingTrx();

    await ensureAccount(trx, { tenantId: 't-1', accountType: 'shop_points', ownerRef: 'm-9' });

    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toMatch(INSERT_PATTERN);
    expect(queries[0].sql).toMatch(CONFLICT_PATTERN);
    expect(queries[0].parameters[0]).toBe('t-1');
    expect(queries[0].parameters[1]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(queries[0].parameters[2]).toBe('shop_points');
    expect(queries[0].parameters[3]).toBe('m-9');
  });
});

describe('forTenant', () => {
  it('provisions issuer, expired, adjustment and migration with owner_ref tenant', async () => {
    const { trx, queries } = recordingTrx();

    await forTenant(trx, 't-1');

    expect(queries).toHaveLength(4);
    expect(queries.map((q) => q.parameters[2])).toEqual(['issuer', 'expired', 'adjustment', 'migration']);
    for (const query of queries) {
      expect(query.parameters[0]).toBe('t-1');
      expect(query.parameters[3]).toBe('tenant');
      expect(query.sql).toMatch(CONFLICT_PATTERN);
    }
  });

  it('issues the same conflict-safe statements on a repeat, so a rerun inserts nothing', async () => {
    const { trx, queries } = recordingTrx();

    await forTenant(trx, 't-1');
    await forTenant(trx, 't-1');

    expect(queries).toHaveLength(8);
    expect(queries.slice(4).map((q) => q.sql)).toEqual(queries.slice(0, 4).map((q) => q.sql));
  });
});

describe('forMembership', () => {
  it('provisions shop_points keyed on the membership id', async () => {
    const { trx, queries } = recordingTrx();

    await forMembership(trx, 't-1', 'm-7');

    expect(queries).toHaveLength(1);
    expect(queries[0].parameters[2]).toBe('shop_points');
    expect(queries[0].parameters[3]).toBe('m-7');
  });
});

describe('forProvider', () => {
  it('provisions redeemed keyed on the provider code', async () => {
    const { trx, queries } = recordingTrx();

    await forProvider(trx, 't-1', 'gotit');

    expect(queries).toHaveLength(1);
    expect(queries[0].parameters[2]).toBe('redeemed');
    expect(queries[0].parameters[3]).toBe('gotit');
  });
});

describe('forCampaign (wired in plan 03-03)', () => {
  it('provisions the campaign_budget account keyed on the campaign id', async () => {
    const { trx, queries } = recordingTrx();

    await forCampaign(trx, 't-1', 'c-1');
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toMatch(INSERT_PATTERN);
    expect(queries[0]!.sql).toMatch(CONFLICT_PATTERN);
    expect(queries[0]!.parameters[2]).toBe('campaign_budget');
    expect(queries[0]!.parameters[3]).toBe('c-1');
  });
});
