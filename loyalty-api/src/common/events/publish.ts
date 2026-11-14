import { CompiledQuery } from 'kysely';
import type PgBoss from 'pg-boss';
import type { KyselyTx } from '../tenancy/tenant-context';
import { EVENT_NAMES, EventName, EventPayloadByName } from './events';

/**
 * pg-boss job database adapter shape. pg-boss declares values as any[] and
 * rows as any[]; the narrower parameter type is accepted because method
 * parameter checks are bivariant.
 */
export interface PgBossJobDb {
  executeSql(text: string, values: unknown[]): Promise<{ rows: unknown[] }>;
}

/**
 * Adapter factory: binds pg-boss's SQL execution to an open Kysely
 * transaction. Every statement pg-boss issues through it, including the
 * job insert, runs on that transaction, so a job exists only if its
 * business change commits, and neither exists on rollback. There is no
 * outbox table and no relay process.
 */
export function createPgBossDbAdapter(trx: KyselyTx): PgBossJobDb {
  return {
    async executeSql(text: string, values: unknown[]): Promise<{ rows: unknown[] }> {
      const result = await trx.executeQuery(CompiledQuery.raw(text, values));
      return { rows: result.rows };
    },
  };
}

/** The part of pg-boss a publisher needs; the real PgBoss instance satisfies it. */
export interface EventSender {
  send(name: string, data: object, options: PgBoss.SendOptions): Promise<string | null>;
}

export interface EventPublisher {
  /**
   * Creates the event as a pg-boss job on the SAME connection and
   * transaction as the business change: boss.send(name, payload, { db })
   * with the adapter bound to trx. Returns the job id, or null when
   * pg-boss deduplicated the send.
   */
  publish<N extends EventName>(trx: KyselyTx, name: N, payload: EventPayloadByName[N]): Promise<string | null>;
}

export function createEventPublisher(boss: EventSender): EventPublisher {
  return {
    publish<N extends EventName>(trx: KyselyTx, name: N, payload: EventPayloadByName[N]): Promise<string | null> {
      const db = createPgBossDbAdapter(trx);
      return boss.send(name, payload, { db });
    },
  };
}

/** The part of pg-boss queue setup needs; the real PgBoss instance satisfies it. */
export interface QueueCreator {
  createQueue(name: string, options?: PgBoss.Queue): Promise<void>;
}

/**
 * Creates one queue per event name. Called when a worker starts, before it
 * attaches handlers; pg-boss createQueue is idempotent, so restarts and
 * concurrent workers are safe.
 */
export async function createQueuesAtStartup(boss: QueueCreator): Promise<void> {
  await Promise.all(EVENT_NAMES.map((name) => boss.createQueue(name)));
}
