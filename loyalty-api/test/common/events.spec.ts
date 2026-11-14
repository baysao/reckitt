import { describe, expect, it } from 'vitest';
import type PgBoss from 'pg-boss';
import {
  BudgetThresholdReachedPayload,
  EVENT_NAMES,
  EventPayloadByName,
  FileProcessedPayload,
  LedgerPostedPayload,
  RedemptionFailedPayload,
  RedemptionIssuedPayload,
  RedemptionPendingPayload,
  ReconciliationFailedPayload,
} from '../../src/common/events/events';
import { createEventPublisher, createPgBossDbAdapter, createQueuesAtStartup, EventSender, PgBossJobDb, QueueCreator } from '../../src/common/events/publish';

const TENANT = '22222222-2222-4222-8222-222222222222';

const samplePayloads: { [N in keyof EventPayloadByName]: EventPayloadByName[N] } = {
  LedgerPosted: {
    tenantId: TENANT, correlationId: 'c-1', txnId: 'txn-1', type: 'EARN',
    membershipId: 'm-1', points: 500, campaignId: 'camp-1',
  },
  BudgetThresholdReached: {
    tenantId: TENANT, correlationId: 'c-2', campaignId: 'camp-1', percent: 80, used: 8000, cap: 10000,
  },
  RedemptionIssued: {
    tenantId: TENANT, correlationId: 'c-3', redemptionId: 'r-1', membershipId: 'm-1', rewardId: 'reward-1',
  },
  RedemptionPending: {
    tenantId: TENANT, correlationId: 'c-4', redemptionId: 'r-1', attempt: 2,
  },
  RedemptionFailed: {
    tenantId: TENANT, correlationId: 'c-5', redemptionId: 'r-1', reason: 'partner confirmed failure',
  },
  FileProcessed: {
    tenantId: TENANT, correlationId: 'c-6', fileId: 'file-1', distributorAccountId: 'dist-1',
    lineCounts: { VALID: 120, INVALID: 3, UNMAPPED: 7 },
  },
  ReconciliationFailed: {
    tenantId: TENANT, correlationId: 'c-7', runDate: '2026-11-14', check: 'ledger-balance',
    difference: -12, sampleIds: ['txn-8', 'txn-9'],
  },
};

function stubSender(): { sender: EventSender; sends: Array<{ name: string; data: object; options: PgBoss.SendOptions }> } {
  const sends: Array<{ name: string; data: object; options: PgBoss.SendOptions }> = [];
  const sender: EventSender = {
    send: async (name, data, options) => {
      sends.push({ name, data, options });
      return `job-${sends.length}`;
    },
  };
  return { sender, sends };
}

interface RecordedQuery {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

function stubTrx(): { trx: any; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];
  const trx = {
    executeQuery: async (query: { sql: string; parameters: readonly unknown[] }) => {
      queries.push({ sql: query.sql, parameters: [...query.parameters] });
      return { rows: [{ id: 'row-1' }] };
    },
  };
  return { trx, queries };
}

describe('EVENT_NAMES', () => {
  it('declares exactly the seven events', () => {
    expect([...EVENT_NAMES]).toEqual([
      'LedgerPosted',
      'BudgetThresholdReached',
      'RedemptionIssued',
      'RedemptionPending',
      'RedemptionFailed',
      'FileProcessed',
      'ReconciliationFailed',
    ]);
  });
});

describe('publish', () => {
  it('sends the event as a pg-boss job with an adapter bound to the transaction', async () => {
    const { sender, sends } = stubSender();
    const { trx } = stubTrx();
    const publisher = createEventPublisher(sender);

    const jobId = await publisher.publish(trx, 'LedgerPosted', samplePayloads.LedgerPosted);

    expect(jobId).toBe('job-1');
    expect(sends).toHaveLength(1);
    expect(sends[0].name).toBe('LedgerPosted');
    expect(sends[0].data).toEqual(samplePayloads.LedgerPosted);
    expect(typeof sends[0].options.db).toBe('object');
  });

  it('routes adapter executeSql onto the open transaction', async () => {
    const { sender, sends } = stubSender();
    const { trx, queries } = stubTrx();
    const publisher = createEventPublisher(sender);

    await publisher.publish(trx, 'RedemptionIssued', samplePayloads.RedemptionIssued);
    const adapter = sends[0].options.db as unknown as PgBossJobDb;
    const rows = await adapter.executeSql('insert into "pgboss"."job" ($1, $2)', ['a', 'b']);

    expect(rows).toEqual({ rows: [{ id: 'row-1' }] });
    expect(queries).toEqual([
      { sql: 'insert into "pgboss"."job" ($1, $2)', parameters: ['a', 'b'] },
    ]);
  });

  it('keeps each publish bound to its own transaction', async () => {
    const { sender, sends } = stubSender();
    const first = stubTrx();
    const second = stubTrx();
    const publisher = createEventPublisher(sender);

    await publisher.publish(first.trx, 'LedgerPosted', samplePayloads.LedgerPosted);
    await publisher.publish(second.trx, 'LedgerPosted', samplePayloads.LedgerPosted);

    const firstAdapter = sends[0].options.db as unknown as PgBossJobDb;
    const secondAdapter = sends[1].options.db as unknown as PgBossJobDb;
    await firstAdapter.executeSql('insert into "pgboss"."job" ($1)', ['first']);
    expect(second.queries).toEqual([]);
    expect(first.queries).toHaveLength(1);
    await secondAdapter.executeSql('insert into "pgboss"."job" ($1)', ['second']);
    expect(second.queries[0].parameters).toEqual(['second']);
    expect(first.queries).toHaveLength(1);
  });
});

describe('createPgBossDbAdapter', () => {
  it('passes the sql text and values through unchanged', async () => {
    const { trx, queries } = stubTrx();
    const adapter = createPgBossDbAdapter(trx);

    await adapter.executeSql('select * from "pgboss"."job" where id = $1', ['job-9']);

    expect(queries).toEqual([
      { sql: 'select * from "pgboss"."job" where id = $1', parameters: ['job-9'] },
    ]);
  });
});

describe('createQueuesAtStartup', () => {
  it('creates one queue per event name, in order', async () => {
    const created: string[] = [];
    const boss: QueueCreator = {
      createQueue: async (name: string) => {
        created.push(name);
      },
    };

    await createQueuesAtStartup(boss);

    expect(created).toEqual([...EVENT_NAMES]);
  });
});

describe('payload shapes', () => {
  it('carries tenantId and correlationId on every payload', () => {
    for (const payload of Object.values(samplePayloads)) {
      expect(payload.tenantId).toBe(TENANT);
      expect(typeof payload.correlationId).toBe('string');
    }
  });
});
