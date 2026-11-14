import { describe, expect, it } from 'vitest';
import { decodeShopCursor, encodeShopCursor } from '../../src/modules/master-data/cursor';
import { decideMappingInsert, MappingExistsError } from '../../src/modules/master-data/mapping.service';
import { decideOwnershipClaim, SkuOwnedByOtherError } from '../../src/modules/master-data/sku.service';
import { detectImportFormat, FormatUnsupportedError, planImportRows, RawImportRow } from '../../src/modules/master-data/imports/membership-import.service';

/** The master-data decision cores with injected stores and plain values: no database. */
describe('distributor customer-code mapping', () => {
  const command = { distributor_id: 'd-1', customer_code: 'KH-001', membership_id: 'm-1' };

  it('accepts a new natural key', () => {
    const decision = decideMappingInsert(undefined, command);
    expect(decision.ok).toBe(true);
  });

  it('refuses a duplicate with MAPPING_EXISTS', () => {
    const decision = decideMappingInsert({ customer_code: 'KH-001' }, command);
    expect(decision.ok).toBe(false);
    if (!decision.ok) {
      const error = decision.error as MappingExistsError & { apiCode: string; apiStatus: number };
      expect(error.name).toBe('MappingExistsError');
      expect(error.apiCode).toBe('MAPPING_EXISTS');
      expect(error.apiStatus).toBe(409);
    }
  });

  it('accepts the same code for another distributor', () => {
    expect(decideMappingInsert(undefined, { ...command, customer_code: 'KH-002' }).ok).toBe(true);
  });
});

describe('sku ownership', () => {
  it('claims an unowned sku', () => {
    expect(decideOwnershipClaim(undefined, 'tenant-a', true)).toEqual({ action: 'claim' });
  });

  it('is a no-op when this tenant already owns it', () => {
    expect(decideOwnershipClaim('tenant-a', 'tenant-a', true)).toEqual({ action: 'noop', tenant_owned: true });
  });

  it('refuses a second claim with SKU_OWNED_BY_OTHER and never names the other tenant', () => {
    try {
      decideOwnershipClaim('tenant-b-uuid-secret', 'tenant-a', true);
      expect.fail('a second claim must be refused');
    } catch (error) {
      const owned = error as SkuOwnedByOtherError & { apiCode: string; apiStatus: number };
      expect(owned.name).toBe('SkuOwnedByOtherError');
      expect(owned.apiCode).toBe('SKU_OWNED_BY_OTHER');
      expect(owned.apiStatus).toBe(409);
      expect(owned.message).not.toContain('tenant-b-uuid-secret');
    }
  });

  it('relinquishes the tenant\u2019s own active ownership', () => {
    expect(decideOwnershipClaim('tenant-a', 'tenant-a', false)).toEqual({ action: 'relinquish' });
  });

  it('is a no-op for owned=false when nobody or somebody else owns it', () => {
    expect(decideOwnershipClaim(undefined, 'tenant-a', false)).toEqual({ action: 'noop', tenant_owned: false });
    expect(decideOwnershipClaim('tenant-b', 'tenant-a', false)).toEqual({ action: 'noop', tenant_owned: false });
  });
});

describe('the membership import', () => {
  it('detects Excel and CSV from the file name and falls back to the mime type', () => {
    expect(detectImportFormat('shops.xlsx')).toBe('xlsx');
    expect(detectImportFormat('shops.CSV')).toBe('csv');
    expect(detectImportFormat('no-extension', 'text/csv')).toBe('csv');
    expect(detectImportFormat('no-extension', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('xlsx');
  });

  it('throws FORMAT_UNSUPPORTED for anything else', () => {
    try {
      detectImportFormat('shops.pdf');
      expect.fail('an unsupported format must be refused');
    } catch (error) {
      const unsupported = error as FormatUnsupportedError & { apiCode: string; apiStatus: number };
      expect(unsupported.name).toBe('FormatUnsupportedError');
      expect(unsupported.apiCode).toBe('FORMAT_UNSUPPORTED');
      expect(unsupported.apiStatus).toBe(422);
    }
  });

  it('plans a valid row with the defaults and the normalised phone', () => {
    const planned = planImportRows([{ shop_name: 'Cua Hang Minh', phone: '0901234567' }], 'THANH_VIEN');
    expect(planned.errors).toEqual([]);
    expect(planned.commands).toEqual([
      {
        row: 1,
        shop_name: 'Cua Hang Minh',
        phone_e164: '+84901234567',
        channel: 'UNSPECIFIED',
        outlet_type: 'UNSPECIFIED',
        tier: 'THANH_VIEN',
        status: 'ACTIVE',
      },
    ]);
  });

  it('collects every bad row instead of failing the first', () => {
    const rows: RawImportRow[] = [
      { shop_name: '', phone: '0901234567' },
      { shop_name: 'Second', phone: 'not-a-phone' },
      { shop_name: 'Third', phone: '' },
      { shop_name: 'Fourth', phone: '0901234568', status: 'CLOSED' },
    ];
    const planned = planImportRows(rows, 'THANH_VIEN');
    expect(planned.commands).toHaveLength(0);
    expect(planned.errors).toEqual([
      { row: 1, issue: 'shop_name is required' },
      { row: 2, issue: 'phone is not a valid phone number: "not-a-phone"' },
      { row: 3, issue: 'phone is required: a shop identity is created per row and stores an encrypted phone' },
      { row: 4, issue: 'status must be one of ACTIVE, BLOCKED' },
    ]);
  });

  it('reads exceljs formula results and trims cell text', () => {
    const planned = planImportRows([{ shop_name: { text: ' Trimmed ' }, phone: { result: '+84901234567' } }], undefined);
    expect(planned.errors).toEqual([]);
    expect(planned.commands[0]).toMatchObject({ shop_name: 'Trimmed', phone_e164: '+84901234567', tier: undefined });
  });
});

describe('cursor pagination encoding', () => {
  it('round-trips the keyset position', () => {
    const encoded = encodeShopCursor({ c: '2026-11-14T09:30:00.000Z', i: '01925a1e-7f3a-7000-8000-000000000001' });
    expect(decodeShopCursor(encoded)).toEqual({ c: '2026-11-14T09:30:00.000Z', i: '01925a1e-7f3a-7000-8000-000000000001' });
  });

  it('treats a missing cursor as the first page', () => {
    expect(decodeShopCursor(undefined)).toBeNull();
    expect(decodeShopCursor('')).toBeNull();
  });

  it('treats a malformed cursor as the first page instead of failing the list', () => {
    expect(decodeShopCursor('not-base64!!')).toBeNull();
    expect(decodeShopCursor(Buffer.from('["not", "json"]').toString('base64url'))).toBeNull();
    expect(decodeShopCursor(Buffer.from(JSON.stringify({ c: 3, i: null })).toString('base64url'))).toBeNull();
  });

  it('encodes to a url-safe opaque string', () => {
    const encoded = encodeShopCursor({ c: '2026-11-14T09:30:00.000Z', i: 'm-1' });
    expect(encoded).not.toMatch(/[+/=]/);
  });
});
