/**
 * Cursor pagination for the master-data lists (api.md section 1: list
 * routes use ?cursor=<opaque>&limit=<n>). The cursor encodes the keyset
 * position (created_at, membership_id) as base64url JSON; a malformed
 * cursor decodes to null and the page restarts from the first row instead
 * of failing the list.
 */
export interface ShopCursor {
  readonly c: string;
  readonly i: string;
}

export function encodeShopCursor(cursor: ShopCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeShopCursor(raw: string | undefined): ShopCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<ShopCursor>;
    if (typeof parsed.c !== 'string' || typeof parsed.i !== 'string') {
      return null;
    }
    return { c: parsed.c, i: parsed.i };
  } catch {
    return null;
  }
}
