import { describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  DeviceMismatchError,
  MembershipBlockedError,
  MembershipNotFoundError,
  MembershipDirectory,
  MembershipRow,
  RefreshInvalidError,
  RefreshTokenStore,
  ShopIdentityService,
  ShopIdentityServiceDependencies,
  decideSessionSwitch,
} from '../../src/modules/identity/shop-identity.service';
import { KyselyDatabase } from '../../src/common/tenancy/tenant-context';
import { RefreshTokenRecord } from '../../src/common/auth/tokens';
import { ColumnCryptoKeys } from '../../src/common/crypto/column-crypto';
import { hashRefreshToken, verifyAccessToken } from '../../src/common/auth/tokens';

/**
 * Session behaviour with injected stores, the way the services call them
 * in production: the refresh store, the membership directory and the
 * signing secret are seams, so the scoping and rotation rules are
 * verified without a database or Redis.
 */

class InMemoryRefreshStore implements RefreshTokenStore {
  readonly records = new Map<string, RefreshTokenRecord>();

  async findByHash(tokenHash: string): Promise<RefreshTokenRecord | undefined> {
    return this.records.get(tokenHash);
  }

  async insert(record: RefreshTokenRecord): Promise<void> {
    this.records.set(record.tokenHash, record);
  }

  async revokeByHash(tokenHash: string, revokedAt: Date): Promise<void> {
    const record = this.records.get(tokenHash);
    if (record) {
      this.records.set(tokenHash, { ...record, revokedAt });
    }
  }

  async revokeFamily(familyId: string, revokedAt: Date): Promise<void> {
    for (const [hash, record] of this.records) {
      if (record.familyId === familyId) {
        this.records.set(hash, { ...record, revokedAt });
      }
    }
  }

  rawTokenOf(hash: string): string {
    for (const record of this.records.values()) {
      if (record.tokenHash === hash) {
        return hash;
      }
    }
    return hash;
  }
}

class InMemoryDirectory implements MembershipDirectory {
  constructor(readonly memberships: MembershipRow[]) {}

  async findMembershipById(membershipId: string): Promise<MembershipRow | undefined> {
    return this.memberships.find((membership) => membership.membership_id === membershipId);
  }

  async listMembershipsOfIdentity(shopIdentityId: string): Promise<MembershipRow[]> {
    return this.memberships.filter((membership) => membership.shop_identity_id === shopIdentityId);
  }

  async listTenantsOfStaff(): Promise<{ tenant_id: string; display_name: string; accent: string | null; roles: string[] }[]> {
    return [];
  }
}

function membership(row: Partial<MembershipRow>): MembershipRow {
  return {
    membership_id: row.membership_id ?? 'membership-1',
    tenant_id: row.tenant_id ?? 'tenant-1',
    shop_identity_id: row.shop_identity_id ?? 'identity-1',
    shop_name: row.shop_name ?? 'Cua hang Hoa',
    current_tier: row.current_tier ?? 'BAC',
    status: row.status ?? 'ACTIVE',
    brand_name: row.brand_name ?? 'Reckitt Vietnam',
    app_name: row.app_name ?? 'Hoa Loyalty',
    logo_object_key: row.logo_object_key ?? null,
    accent: row.accent ?? '#b8336a',
  };
}

function buildService(memberships: MembershipRow[]): { service: ShopIdentityService; store: InMemoryRefreshStore; now: Date } {
  const now = new Date('2026-11-14T12:00:00Z');
  const store = new InMemoryRefreshStore();
  const keys: ColumnCryptoKeys = { keyVersion: 1, masterKey: Buffer.alloc(32, 7), hmacKey: Buffer.alloc(32, 9) };
  const deps: ShopIdentityServiceDependencies = {
    limiter: { incr: async () => 1 } as never,
    refreshStore: store,
    directory: new InMemoryDirectory(memberships),
  };
  const service = new ShopIdentityService(
    {} as unknown as KyselyDatabase,
    {} as unknown as KyselyDatabase,
    keys,
    new ConfigService({ JWT_SECRET: 'test-signing-secret' }),
    deps,
  );
  return { service, store, now };
}

function seedShopSession(store: InMemoryRefreshStore, subjectId: string, deviceId = 'device-1'): string {
  const raw = 'raw-refresh-token-for-tests';
  store.records.set(hashRefreshToken(raw), {
    tokenHash: hashRefreshToken(raw),
    subjectType: 'SHOP',
    subjectId,
    deviceId,
    familyId: 'family-1',
    expiresAt: new Date('2026-12-14T12:00:00Z'),
    revokedAt: null,
  });
  return raw;
}

describe('session switch scoping', () => {
  const twoBrandShop = [
    membership({ membership_id: 'membership-1', tenant_id: 'tenant-1', accent: '#b8336a', brand_name: 'Brand One', app_name: 'App One' }),
    membership({ membership_id: 'membership-2', tenant_id: 'tenant-2', accent: '#2a4fc7', brand_name: 'Brand Two', app_name: 'App Two' }),
  ];

  it('issues an access token scoped to the chosen membership only', async () => {
    const { service, store, now } = buildService(twoBrandShop);
    const raw = seedShopSession(store, 'identity-1');
    const principal = await service.resolveSessionPrincipal(raw, now);

    const result = await service.switchSession(principal, { membership_id: 'membership-2' }, now);

    const claims = await verifyAccessToken(result.access_token, 'test-signing-secret');
    expect(claims).toMatchObject({
      kind: 'shop',
      shopIdentityId: 'identity-1',
      tenantId: 'tenant-2',
      membershipId: 'membership-2',
    });
    expect(result.expires_in).toBe(900);
    expect(result.refresh_token).toBeDefined();
  });

  it('rotates the session onto the chosen membership for the later refresh', async () => {
    const { service, store, now } = buildService(twoBrandShop);
    const raw = seedShopSession(store, 'identity-1');
    const principal = await service.resolveSessionPrincipal(raw, now);

    const result = await service.switchSession(principal, { membership_id: 'membership-2' }, now);

    expect(store.records.has(hashRefreshToken(raw))).toBe(true);
    expect(store.records.get(hashRefreshToken(raw))?.revokedAt).toEqual(now);
    const rotatedHash = hashRefreshToken(result.refresh_token as string);
    expect(store.records.get(rotatedHash)).toMatchObject({
      subjectType: 'SHOP',
      subjectId: 'membership-2',
      deviceId: 'device-1',
    });
  });

  it('refuses a membership the shop does not own with MEMBERSHIP_NOT_FOUND and no detail', async () => {
    const { service, store, now } = buildService([
      membership({ membership_id: 'membership-1', shop_identity_id: 'identity-1' }),
      membership({ membership_id: 'membership-9', shop_identity_id: 'identity-9' }),
    ]);
    const raw = seedShopSession(store, 'identity-1');
    const principal = await service.resolveSessionPrincipal(raw, now);

    await expect(service.switchSession(principal, { membership_id: 'membership-9' }, now)).rejects.toThrow(MembershipNotFoundError);
    await expect(service.switchSession(principal, { membership_id: 'membership-missing' }, now)).rejects.toThrow(MembershipNotFoundError);
  });

  it('refuses a blocked membership with MEMBERSHIP_BLOCKED', async () => {
    const { service, store, now } = buildService([membership({ membership_id: 'membership-1', status: 'BLOCKED' })]);
    const raw = seedShopSession(store, 'identity-1');
    const principal = await service.resolveSessionPrincipal(raw, now);

    await expect(service.switchSession(principal, { membership_id: 'membership-1' }, now)).rejects.toThrow(MembershipBlockedError);
  });

  it('keeps the pure decision in step: ownership first, then the status', () => {
    const owned = membership({ shop_identity_id: 'identity-1', status: 'PENDING_LINK' });
    const decision = decideSessionSwitch('identity-1', owned);
    expect(decision.ok).toBe(false);
    expect(() => {
      const decision = decideSessionSwitch('identity-1', owned);
      if (!decision.ok) throw decision.error;
    }).toThrow(MembershipBlockedError);
    expect(() => {
      const decision = decideSessionSwitch('identity-1', membership({ shop_identity_id: 'someone-else' }));
      if (!decision.ok) throw decision.error;
    }).toThrow(MembershipNotFoundError);
  });

  it('lists both brands with the switcher fields and a zero balance', async () => {
    const { service, now } = buildService(twoBrandShop);
    const principal = { kind: 'shop' as const, subjectId: 'identity-1' };

    const result = await service.getMemberships(principal, now);

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      membership_id: 'membership-1',
      tenant_id: 'tenant-1',
      brand_name: 'Brand One',
      app_name: 'App One',
      accent: '#b8336a',
      tier: 'BAC',
      balance: 0,
      as_of: now.toISOString(),
    });
    expect(result.items[1]).toMatchObject({ brand_name: 'Brand Two', accent: '#2a4fc7' });
  });
});

describe('refresh rotation and reuse', () => {
  it('rotates a live membership-scoped token and re-issues the same scope', async () => {
    const { service, store, now } = buildService([membership({ membership_id: 'membership-1' })]);
    const raw = seedShopSession(store, 'membership-1');

    const result = await service.refreshSession(null, { refresh_token: raw, device_id: 'device-1' }, now);

    const claims = await verifyAccessToken(result.access_token, 'test-signing-secret');
    expect(claims).toMatchObject({ kind: 'shop', shopIdentityId: 'identity-1', tenantId: 'tenant-1', membershipId: 'membership-1' });
    expect(result.refresh_token).not.toBe(raw);
    expect(store.records.get(hashRefreshToken(raw))?.revokedAt).toEqual(now);
    expect(store.records.get(hashRefreshToken(result.refresh_token))?.revokedAt).toBeNull();
    expect(result.expires_in).toBe(900);
  });

  it('revokes the whole family when a rotated token is reused', async () => {
    const { service, store, now } = buildService([membership({ membership_id: 'membership-1' })]);
    const raw = seedShopSession(store, 'membership-1');
    const first = await service.refreshSession(null, { refresh_token: raw, device_id: 'device-1' }, now);

    await expect(service.refreshSession(null, { refresh_token: raw, device_id: 'device-1' }, now)).rejects.toThrow(RefreshInvalidError);
    expect(store.records.get(hashRefreshToken(first.refresh_token))?.revokedAt).toEqual(now);
    await expect(service.refreshSession(null, { refresh_token: first.refresh_token, device_id: 'device-1' }, now)).rejects.toThrow(RefreshInvalidError);
  });

  it('refuses a token bound to another device with DEVICE_MISMATCH', async () => {
    const { service, store, now } = buildService([membership({ membership_id: 'membership-1' })]);
    const raw = seedShopSession(store, 'membership-1');

    await expect(service.refreshSession(null, { refresh_token: raw, device_id: 'device-2' }, now)).rejects.toThrow(DeviceMismatchError);
    expect(store.records.get(hashRefreshToken(raw))?.revokedAt).toBeNull();
  });

  it('refuses an unknown token and a shop session with no brand selected', async () => {
    const { service, store, now } = buildService([]);
    await expect(service.refreshSession(null, { refresh_token: 'no-such-token' }, now)).rejects.toThrow(RefreshInvalidError);

    const raw = seedShopSession(store, 'identity-1');
    await expect(service.refreshSession(null, { refresh_token: raw, device_id: 'device-1' }, now)).rejects.toThrow(RefreshInvalidError);
    expect(store.records.get(hashRefreshToken(raw))?.revokedAt).toBeNull();
  });

  it('logout revokes the presented token and stays idempotent', async () => {
    const { service, store, now } = buildService([membership({ membership_id: 'membership-1' })]);
    const raw = seedShopSession(store, 'membership-1');

    await service.logout(raw, now);
    expect(store.records.get(hashRefreshToken(raw))?.revokedAt).toEqual(now);

    await service.logout(raw, now);
    expect(store.records.get(hashRefreshToken(raw))?.revokedAt).toEqual(now);
  });
});
