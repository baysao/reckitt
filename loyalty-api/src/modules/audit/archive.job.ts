import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB, PLATFORM_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, platformOps } from '../../common/tenancy/tenant-context';
import { vietnamDayBounds, vietnamDayString } from '../../common/tenancy/business-date';

/**
 * The audit archive job (spec section 12: rows are archived daily to a
 * write-once storage bucket; plan Task 2: 23:00 daily). At 23:00 on day
 * D it copies the COMPLETE previous day's audit_record rows into the
 * bucket as JSONL. Locally the bucket is the Garage S3 API (DECISIONS
 * D-001); Object Lock is not enabled locally, so the write-once
 * guarantee is the managed provider's at deployment (Open Question 8).
 *
 * Singleton key: archive:{date} (for example archive:2026-11-13). The
 * job must run once per calendar day; re-running the same date rewrites
 * the same object key with the same content, so a retry converges
 * instead of duplicating.
 *
 * The scheduler module arrives in a later phase; until then nothing
 * auto-starts the timer and the run mode wiring calls scheduleDailyAt23
 * explicitly (a named seam, mirroring the tenancy ledger stub).
 */

/** Injection token for the bucket write seam. */
export const AUDIT_ARCHIVE_STORE = 'AUDIT_ARCHIVE_STORE';

export interface AuditArchiveStore {
  put(key: string, body: string): Promise<void>;
}

export const ARCHIVE_BUCKET = 'loyalty-local';

/** The hour of day (local, Asia/Ho_Chi_Minh) the archive runs at. */
export const ARCHIVE_AT_HOUR = 23;

export class S3AuditArchiveStore implements AuditArchiveStore {
  constructor(
    private readonly s3: S3Client,
    private readonly bucket: string = ARCHIVE_BUCKET,
  ) {}

  async put(key: string, body: string): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body }));
  }
}

/** Builds the Garage S3 client from the environment (defaults match scripts/verify-s3.mjs). */
export function s3ClientFromEnv(env: Record<string, string | undefined>): S3Client {
  return new S3Client({
    endpoint: env.GARAGE_S3_ENDPOINT ?? 'http://localhost:3900',
    region: env.GARAGE_S3_REGION ?? 'garage',
    credentials: {
      accessKeyId: env.GARAGE_KEY_ID ?? '',
      secretAccessKey: env.GARAGE_KEY_SECRET ?? '',
    },
    forcePathStyle: true,
  });
}

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

/** Milliseconds until the next run at ARCHIVE_AT_HOUR in Asia/Ho_Chi_Minh. */
export function msUntilNextRun(now: Date, hour: number = ARCHIVE_AT_HOUR): number {
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const shiftedHour = shifted.getUTCHours() + shifted.getUTCMinutes() / 60 + shifted.getUTCSeconds() / 3600 + shifted.getUTCMilliseconds() / 3600000;
  const daysAhead = shiftedHour >= hour ? 1 : 0;
  const nextShiftedMidnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + daysAhead) + hour * 60 * 60 * 1000;
  return Math.max(nextShiftedMidnight - (now.getTime() + 7 * 60 * 60 * 1000), 1000);
}

@Injectable()
export class AuditArchiveJob {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(PLATFORM_DB) private readonly platformDb: KyselyDatabase,
    @Inject(AUDIT_ARCHIVE_STORE) private readonly store: AuditArchiveStore,
  ) {}

  /**
   * Archives one calendar day (its [00:00, 24:00) window in
   * Asia/Ho_Chi_Minh) as JSONL under audit-archive/{date}.jsonl. The
   * read runs through platformOps: audit_record is tenant-scoped under
   * FORCE row level security, so only the platform_ops pool sees every
   * brand's rows, and the platform_audit_record row the call writes is
   * the archive's own audit trail.
   */
  async archiveDay(date: Date): Promise<{ date: string; count: number; object_key: string }> {
    const day = vietnamDayString(date);
    const bounds = vietnamDayBounds(date);
    const rows = await platformOps(this.db, this.platformDb, async (trx) => {
      return selectRows(
        trx,
        sql`select tenant_id, audit_id, actor_id, action, subject_type, subject_id, detail, occurred_at
            from audit_record
            where occurred_at >= ${bounds.start} and occurred_at < ${bounds.end}
            order by occurred_at asc, audit_id asc`.compile(trx),
      );
    }, {
      actorType: 'PLATFORM_JOB',
      actorId: 'audit.archive',
      action: 'audit.archive',
      // The row count is not knowable before fn runs, so the detail
      // carries the day; the archived object itself is the count's
      // evidence.
      detail: { day },
    });
    const objectKey = `audit-archive/${day}.jsonl`;
    const body = rows.map((row) => JSON.stringify(row)).join('\n');
    await this.store.put(objectKey, body === '' ? '' : `${body}\n`);
    return { date: day, count: rows.length, object_key: objectKey };
  }

  /**
   * Arms the daily 23:00 run. At fire time it archives the PREVIOUS
   * day (the day that is complete at 23:00), then rearms itself for the
   * next day.
   */
  scheduleDailyAt23(now: Date): void {
    this.stop();
    this.timer = setTimeout(() => {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      this.archiveDay(yesterday)
        .then((result) => {
          console.log(`audit archive ok: ${result.count} rows to ${result.object_key}`);
        })
        .catch((error: unknown) => {
          console.error('audit archive failed', error);
        })
        .finally(() => {
          this.scheduleDailyAt23(new Date());
        });
    }, msUntilNextRun(now));
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

export function buildArchiveStore(config: ConfigService): S3AuditArchiveStore {
  return new S3AuditArchiveStore(
    s3ClientFromEnv({
      GARAGE_S3_ENDPOINT: config.get<string | undefined>('GARAGE_S3_ENDPOINT'),
      GARAGE_S3_REGION: config.get<string | undefined>('GARAGE_S3_REGION'),
      GARAGE_KEY_ID: config.get<string | undefined>('GARAGE_KEY_ID'),
      GARAGE_KEY_SECRET: config.get<string | undefined>('GARAGE_KEY_SECRET'),
    }),
  );
}
