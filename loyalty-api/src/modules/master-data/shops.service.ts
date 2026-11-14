import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB, COLUMN_CRYPTO_KEYS } from '../../common/common.module';
import { ColumnCryptoKeys, decryptColumn } from '../../common/crypto/column-crypto';
import { KyselyDatabase, KyselyTx, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';
import { maskPhone } from '../identity/linking.service';
import { decodeShopCursor, encodeShopCursor } from './cursor';

/**
 * Shops (api.md section 10): the staff shop list over shop_membership
 * joined to shop_identity, and the Super Admin status and territory
 * patch. The list is cursor-paginated over (created_at, membership_id)
 * ascending; phone_masked is built by decrypting the stored ciphertext
 * and masking it (country prefix and last three digits), never from the
 * blind index, which is a lookup key and not displayable data.
 */

/** The statuses a PATCH may set (api.md: ACTIVE|BLOCKED only). */
const PATCHABLE_STATUSES = ['ACTIVE', 'BLOCKED'] as const;

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

interface RawRow {
  readonly [column: string]: unknown;
}

async function selectRows(trx: KyselyTx, query: CompiledQuery): Promise<RawRow[]> {
  const result = await trx.executeQuery(query);
  return result.rows as RawRow[];
}

export interface ShopListItem {
  readonly membership_id: string;
  readonly name: string;
  readonly phone_masked: string;
  readonly tier: string;
  readonly balance: number;
  readonly status: string;
}

export interface ShopPage {
  readonly items: ShopListItem[];
  readonly next_cursor: string | null;
  readonly as_of: string;
}

/** The decrypted-then-masked display phone, or the *** placeholder when decryption fails. */
export function displayPhone(row: RawRow, keys: ColumnCryptoKeys): string {
  const envelope = row.phone_ciphertext;
  if (!(envelope instanceof Buffer)) {
    return '***';
  }
  try {
    const phone = decryptColumn(envelope, (version) => (version === keys.keyVersion ? keys.masterKey : undefined)).plaintext;
    return maskPhone(phone);
  } catch {
    return '***';
  }
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return DEFAULT_LIMIT;
  }
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

@Injectable()
export class ShopsService {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(COLUMN_CRYPTO_KEYS) private readonly keys: ColumnCryptoKeys,
  ) {}

  /**
   * GET /v1/shops: the keyset page. balance is 0 and as_of is now: the
   * ledger lands in phase 2 (migration 0003) and the nightly run owns the
   * real balance; the shape already carries both fields.
   */
  async listShops(tenantId: string, query: { cursor?: string; limit?: number; q?: string; tier?: string; status?: string }, now: Date): Promise<ShopPage> {
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const limit = clampLimit(query.limit);
      const conditions = [sql`m.tenant_id = ${tenantId}`];
      if (query.q !== undefined && query.q !== '') {
        conditions.push(sql`m.shop_name ilike ${`%${query.q}%`}`);
      }
      if (query.tier !== undefined && query.tier !== '') {
        conditions.push(sql`m.current_tier = ${query.tier}`);
      }
      if (query.status !== undefined && query.status !== '') {
        conditions.push(sql`m.status = ${query.status}`);
      }
      const cursor = decodeShopCursor(query.cursor);
      if (cursor) {
        conditions.push(sql`(m.created_at, m.membership_id) > (${cursor.c}::timestamptz, ${cursor.i}::uuid)`);
      }
      const rows = await selectRows(
        trx,
        sql`select m.membership_id, m.shop_name, m.current_tier, m.status, m.created_at, i.phone_ciphertext
            from shop_membership m
            join shop_identity i on i.shop_identity_id = m.shop_identity_id
            where ${sql.join(conditions, sql` and `)}
            order by m.created_at asc, m.membership_id asc
            limit ${limit + 1}`.compile(trx),
      );
      const page = rows.slice(0, limit);
      const items: ShopListItem[] = page.map((row) => ({
        membership_id: row.membership_id as string,
        name: row.shop_name as string,
        phone_masked: displayPhone(row, this.keys),
        tier: row.current_tier as string,
        balance: 0,
        status: row.status as string,
      }));
      const last = page[page.length - 1];
      const nextCursor = rows.length > limit && last
        ? encodeShopCursor({ c: new Date(last.created_at as string).toISOString(), i: last.membership_id as string })
        : null;
      return { items, next_cursor: nextCursor, as_of: now.toISOString() };
    });
  }

  /**
   * PATCH /v1/shops/{membership_id}: status ACTIVE|BLOCKED and the
   * territory, audited. A membership of another tenant is 404 (api.md
   * section 1: a row from another tenant never confirms it exists).
   */
  async updateShop(
    tenantId: string,
    actorId: string,
    membershipId: string,
    patch: { status?: string; territory_id?: string | null },
  ): Promise<{ membership: { membership_id: string; status: string; territory_id: string | null } }> {
    if (patch.status !== undefined && !PATCHABLE_STATUSES.includes(patch.status as (typeof PATCHABLE_STATUSES)[number])) {
      throw Object.assign(new Error(`status must be one of ${PATCHABLE_STATUSES.join(', ')}`), apiError(422, 'RULE_INVALID', [
        { field: 'status', issue: `must be one of ${PATCHABLE_STATUSES.join(', ')}` },
      ]));
    }
    return withTenantTransaction(this.db, tenantId, async (trx) => {
      const rows = await selectRows(
        trx,
        sql`select membership_id, status, territory_id from shop_membership
            where tenant_id = ${tenantId} and membership_id = ${membershipId}`.compile(trx),
      );
      if (rows.length === 0) {
        throw Object.assign(new Error('no such membership'), apiError(404, 'NOT_FOUND'));
      }
      const status = patch.status ?? (rows[0].status as string);
      const territoryId = patch.territory_id !== undefined ? patch.territory_id : (rows[0].territory_id as string | null);
      await trx.executeQuery(
        sql`update shop_membership set status = ${status}, territory_id = ${territoryId}, updated_at = now()
            where tenant_id = ${tenantId} and membership_id = ${membershipId}`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId,
        action: 'EDIT',
        subjectType: 'SHOP_MEMBERSHIP',
        subjectId: membershipId,
        detail: { ...patch },
      });
      return { membership: { membership_id: membershipId, status, territory_id: territoryId } };
    });
  }
}
