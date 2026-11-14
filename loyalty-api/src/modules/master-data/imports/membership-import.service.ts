import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { Workbook } from 'exceljs';
// The root entry point only: csv-parse's exports map blocks the ./lib/sync
// subpath for both node and vite resolution.
import { parse as parseCsvCallback } from 'csv-parse';
import { APP_DB, COLUMN_CRYPTO_KEYS } from '../../../common/common.module';
import { ColumnCryptoKeys, encryptColumn, hmacBlindIndex, normalisePhone } from '../../../common/crypto/column-crypto';
import { KyselyDatabase, KyselyTx, uuidv7, withTenantTransaction, writeTenantAudit } from '../../../common/tenancy/tenant-context';
import { apiError } from '../../shared/api-boundary';
import { forMembership } from '../../ledger/accounts';
import { AlreadyLinkedError, maskPhone } from '../../identity/linking.service';

/**
 * Membership import (api.md section 10 POST/GET /v1/shops/imports): a
 * Super Admin uploads an Excel or CSV file of shops, each row becomes a
 * shop_membership over a shop_identity (created when the phone is new),
 * bad rows are collected as per-row errors instead of failing the file.
 *
 * Import runs live in an in-memory Map on this service. Documented seam:
 * a durable import_runs table arrives with a later migration if the
 * owner wants history; the in-memory map is acceptable for phase 1
 * because the demo seed is the only writer.
 */

/** Thrown when the uploaded file is neither Excel nor CSV; maps to FORMAT_UNSUPPORTED. */
export class FormatUnsupportedError extends Error {
  constructor(detail: string) {
    super(`unsupported import format: ${detail}`);
    this.name = 'FormatUnsupportedError';
    return Object.assign(this, apiError(422, 'FORMAT_UNSUPPORTED'));
  }
}

export type ImportFormat = 'xlsx' | 'csv';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XLS_MIME = 'application/vnd.ms-excel';

/** Detects the format from the file name, falling back to the mime type. */
export function detectImportFormat(fileName: string, mimeType?: string): ImportFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    return 'xlsx';
  }
  if (lower.endsWith('.csv')) {
    return 'csv';
  }
  if (mimeType === 'text/csv') {
    return 'csv';
  }
  if (mimeType === XLSX_MIME || mimeType === XLS_MIME) {
    return 'xlsx';
  }
  throw new FormatUnsupportedError(`${JSON.stringify(fileName)} is not an Excel or CSV file`);
}

/** A header-keyed row as the file cells land (exceljs cell objects included). */
export interface RawImportRow {
  readonly [column: string]: unknown;
}

/** An importable row after field validation, with its 1-based data row number. */
export interface PlannedImportRow {
  readonly row: number;
  readonly shop_name: string;
  readonly phone_e164: string;
  readonly channel: string;
  readonly outlet_type: string;
  readonly tier?: string;
  readonly status: string;
}

const DEFAULT_CHANNEL = 'UNSPECIFIED';
const DEFAULT_OUTLET_TYPE = 'UNSPECIFIED';
const DEFAULT_STATUS = 'ACTIVE';
/** Importable statuses: the shop_membership CHECK forbids everything else. */
const IMPORTABLE_STATUSES = ['ACTIVE', 'BLOCKED'] as const;

function cellText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object' && value !== null && 'text' in (value as Record<string, unknown>)) {
    return String((value as { text?: unknown }).text ?? '').trim();
  }
  if (typeof value === 'object' && value !== null && 'result' in (value as Record<string, unknown>)) {
    return String((value as { result?: unknown }).result ?? '').trim();
  }
  return String(value).trim();
}

/**
 * The pure row planner: validates every row's fields and collects ALL bad
 * rows (the import reports every error, not the first). Row numbers are
 * 1-based over the data rows, the header line excluded. The phone column
 * is nullable in the file, but a row without a parseable phone is a
 * per-row error: shop_identity stores NOT NULL encrypted phone columns,
 * so such a row cannot become an identity.
 */
export function planImportRows(rows: readonly RawImportRow[], defaultTier?: string): { commands: PlannedImportRow[]; errors: { row: number; issue: string }[] } {
  const commands: PlannedImportRow[] = [];
  const errors: { row: number; issue: string }[] = [];
  rows.forEach((raw, index) => {
    const rowNumber = index + 1;
    const shopName = cellText(raw.shop_name);
    const phoneRaw = cellText(raw.phone);
    const issues: string[] = [];
    if (shopName === '') {
      issues.push('shop_name is required');
    }
    let e164 = '';
    if (phoneRaw === '') {
      issues.push('phone is required: a shop identity is created per row and stores an encrypted phone');
    } else {
      try {
        e164 = normalisePhone(phoneRaw);
      } catch {
        issues.push(`phone is not a valid phone number: ${JSON.stringify(phoneRaw)}`);
      }
    }
    const status = cellText(raw.status) || DEFAULT_STATUS;
    if (!IMPORTABLE_STATUSES.includes(status as (typeof IMPORTABLE_STATUSES)[number])) {
      issues.push(`status must be one of ${IMPORTABLE_STATUSES.join(', ')}`);
    }
    if (issues.length > 0) {
      errors.push({ row: rowNumber, issue: issues.join('; ') });
      return;
    }
    commands.push({
      row: rowNumber,
      shop_name: shopName,
      phone_e164: e164,
      channel: cellText(raw.channel) || DEFAULT_CHANNEL,
      outlet_type: cellText(raw.outlet_type) || DEFAULT_OUTLET_TYPE,
      tier: cellText(raw.tier) || defaultTier,
      status,
    });
  });
  return { commands, errors };
}

export interface ImportRun {
  readonly import_id: string;
  readonly file_name: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  created: number;
  linked: number;
  errors: { row: number; issue: string }[];
  finished_at: string | null;
}

/** The file part the multipart interceptor hands over (multer memory storage). */
export interface UploadedImportFile {
  readonly originalname: string;
  readonly mimetype?: string;
  readonly buffer: Buffer;
}

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectOneRow(trx: KyselyTx, query: CompiledQuery): Promise<RawRow | undefined> {
  const result = await trx.executeQuery(query);
  return result.rows[0] as RawRow | undefined;
}

@Injectable()
export class MembershipImportService {
  /** The in-memory run store; the durable import_runs table is the later-phase seam. */
  private readonly runs = new Map<string, ImportRun>();

  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(COLUMN_CRYPTO_KEYS) private readonly keys: ColumnCryptoKeys,
  ) {}

  async getImport(tenantId: string, importId: string): Promise<{ import_id: string; status: string; created: number; linked: number; errors: { row: number; issue: string }[] }> {
    const run = this.runs.get(importId);
    if (!run) {
      throw Object.assign(new Error('no such import'), apiError(404, 'NOT_FOUND'));
    }
    // Runs are keyed per service instance but must never leak across brands.
    if (!this.tenantOwnsRun(tenantId, run)) {
      throw Object.assign(new Error('no such import'), apiError(404, 'NOT_FOUND'));
    }
    return { import_id: run.import_id, status: run.status, created: run.created, linked: run.linked, errors: run.errors };
  }

  private tenantOwnsRun(tenantId: string, run: ImportRun): boolean {
    const scoped = run as ImportRun & { readonly tenant_id?: string };
    return scoped.tenant_id === tenantId;
  }

  /**
   * POST /v1/shops/imports: format detection and the whole row loop run
   * before the 202 returns, so a small file reports its final numbers on
   * the follow-up GET immediately. Per-row failures are collected, never
   * fatal; only an unexpected failure outside the row loop marks the run
   * FAILED.
   */
  async startImport(tenantId: string, actorId: string, file: UploadedImportFile): Promise<{ import_id: string }> {
    const format = detectImportFormat(file.originalname, file.mimetype);
    const rawRows = format === 'csv' ? await this.parseCsv(file.buffer.toString('utf8')) : await this.parseWorkbook(file.buffer);
    const run: ImportRun & { readonly tenant_id: string } = {
      import_id: uuidv7(),
      tenant_id: tenantId,
      file_name: file.originalname,
      status: 'PROCESSING',
      created: 0,
      linked: 0,
      errors: [],
      finished_at: null,
    };
    this.runs.set(run.import_id, run);
    try {
      const defaultTier = await this.firstTierCode(tenantId);
      const planned = planImportRows(rawRows, defaultTier);
      run.errors.push(...planned.errors);
      for (const command of planned.commands) {
        try {
          const outcome = await this.importRow(tenantId, actorId, command);
          if (outcome === 'created') {
            run.created += 1;
          } else {
            run.linked += 1;
          }
        } catch (error) {
          run.errors.push({ row: command.row, issue: error instanceof Error ? error.message : 'row failed' });
        }
      }
      run.status = 'COMPLETED';
    } catch (error) {
      run.status = 'FAILED';
      run.errors.push({ row: 0, issue: error instanceof Error ? error.message : 'import failed' });
    }
    run.finished_at = new Date().toISOString();
    return { import_id: run.import_id };
  }

  parseCsv(text: string): Promise<RawImportRow[]> {
    return new Promise((resolve, reject) => {
      parseCsvCallback(
        text,
        { columns: true, bom: true, trim: true, skip_empty_lines: true },
        (error: Error | undefined, records: RawImportRow[] | undefined) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(records ?? []);
        },
      );
    });
  }

  async parseWorkbook(buffer: Buffer): Promise<RawImportRow[]> {
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      return [];
    }
    const headers = new Map<number, string>();
    sheet.getRow(1).eachCell((cell, colNumber) => {
      const name = cellText(cell.value);
      if (name !== '') {
        headers.set(colNumber, name);
      }
    });
    const rows: RawImportRow[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return;
      }
      const record: Record<string, unknown> = {};
      let hasValue = false;
      for (const [colNumber, name] of headers) {
        const value = row.getCell(colNumber).value;
        record[name] = value;
        if (value !== null && value !== undefined) {
          hasValue = true;
        }
      }
      if (hasValue) {
        rows.push(record);
      }
    });
    return rows;
  }

  private async firstTierCode(tenantId: string): Promise<string | undefined> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const settings = await selectOneRow(trx, sql`select tiers from tenant_settings where tenant_id = ${tenantId}`.compile(trx));
      const tiers = (settings?.tiers as { code: string }[] | undefined) ?? [];
      return tiers[0]?.code;
    });
  }

  /**
   * One row, one transaction: identity resolved by the blind index or
   * created encrypted, the membership inserted (a second membership for
   * the same identity and brand refuses with ALREADY_LINKED), and the
   * audit row written on the same transaction.
   */
  private async importRow(tenantId: string, actorId: string, command: PlannedImportRow): Promise<'created' | 'linked'> {
    const phoneHmac = hmacBlindIndex(command.phone_e164, this.keys.hmacKey, this.keys.keyVersion);
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const existingIdentity = await selectOneRow(trx, sql`select shop_identity_id from shop_identity where phone_hmac = ${phoneHmac}`.compile(trx));
      let createdIdentity = false;
      let identityId: string;
      if (existingIdentity) {
        identityId = existingIdentity.shop_identity_id as string;
      } else {
        identityId = uuidv7();
        await trx.executeQuery(
          sql`insert into shop_identity (shop_identity_id, phone_ciphertext, phone_hmac, key_version, verification_status, status)
              values (${identityId}, ${encryptColumn(command.phone_e164, this.keys.masterKey, this.keys.keyVersion)}, ${phoneHmac}, ${this.keys.keyVersion}, 'UNVERIFIED', 'ACTIVE')`.compile(trx),
        );
        createdIdentity = true;
      }
      const existingMembership = await selectOneRow(
        trx,
        sql`select membership_id from shop_membership
            where tenant_id = ${tenantId} and shop_identity_id = ${identityId}`.compile(trx),
      );
      if (existingMembership) {
        throw new AlreadyLinkedError();
      }
      const membershipId = uuidv7();
      await trx.executeQuery(
        sql`insert into shop_membership (tenant_id, membership_id, shop_identity_id, shop_name, channel, outlet_type, current_tier, status, linked_via, created_by)
            values (${tenantId}, ${membershipId}, ${identityId}, ${command.shop_name}, ${command.channel}, ${command.outlet_type}, ${command.tier ?? 'THANH_VIEN'}, ${command.status}, 'BRAND_IMPORT', ${actorId})`.compile(trx),
      );
      await forMembership(trx, tenantId, membershipId);
      await writeTenantAudit(trx, {
        tenantId,
        actorId,
        action: 'CREATE',
        subjectType: 'SHOP_MEMBERSHIP',
        subjectId: membershipId,
        detail: { shop_name: command.shop_name, phone_masked: maskPhone(command.phone_e164), tier: command.tier ?? 'THANH_VIEN', status: command.status, row: command.row },
      });
      return createdIdentity ? 'created' : 'linked';
    });
  }
}
