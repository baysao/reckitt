import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { asEnvelope, bootApi, E2EApp, uniquePhone, uniqueRun } from '../support/e2e-app';
import { seededState, SeededState } from '../support/seeded-state';

/**
 * Isolation suite for the master-data controller (plan 01-04 Task 3,
 * api.md section 10 minus the phase 9 field-sales rows), against the
 * seeded two-tenant compose database. The distributor rows the mappings
 * need are created through the platform console with a minted operator
 * token (the platform routes accept it; tenant-scoped staff tokens are
 * refused there, covered in tenancy-identity.e2e-spec.ts).
 *
 * The isolation rule under test: a tenant A token never reads or writes
 * tenant B rows, per the api.md envelope: reads return the other tenant
 * rows never (404 NOT_FOUND for addressed rows, absence in lists), the
 * duplicate mapping is MAPPING_EXISTS, a second owner claim on a sku is
 * SKU_OWNED_BY_OTHER without naming the other tenant, and route plans
 * scope to the tenant's own rep and memberships. Fixtures (shops,
 * mappings, skus) use per-run unique keys so re-runs converge.
 */

const TIMEOUT = 30000;

describe('master-data isolation (e2e, compose database)', () => {
  let ctx: E2EApp;
  let seed: SeededState;
  let adminA: string;
  let makerA: string;
  let adminB: string;
  let operator: string;
  let distributorA: string;
  let distributorB: string;
  let shopAPhone: string;
  let shopAMembership: string;
  let shopBMembership: string;
  let mappingACode: string;
  let mappingAId: string;
  let mappingBId: string;
  let skuA: string;
  let skuB: string;
  const fixtureShopNames: { A: string; B: string } = { A: '', B: '' };

  beforeAll(async () => {
    ctx = await bootApi();
    seed = await seededState(ctx);
    adminA = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.adminId, roles: ['SUPER_ADMIN'] });
    makerA = await ctx.staffToken({ tenantId: seed.A.tenantId, staffUserId: seed.A.makerId, roles: ['TM_MAKER'] });
    adminB = await ctx.staffToken({ tenantId: seed.B.tenantId, staffUserId: seed.B.adminId, roles: ['SUPER_ADMIN'] });
    operator = await ctx.operatorToken('e2e-operator');

    // One platform distributor account linked to BOTH tenants: each tenant
    // gets its own distributor row (the platform table is shared, the
    // tenant view is not).
    const account = await request(ctx.http)
      .post('/v1/platform/distributor-accounts')
      .set('Authorization', `Bearer ${operator}`)
      .send({ name: `E2E MD Distributor ${uniqueRun()}`, sftp: false, api: true });
    expect(account.status).toBe(201);
    const accountId = account.body.distributor_account_id as string;
    const linkA = await request(ctx.http)
      .post(`/v1/platform/distributor-accounts/${accountId}/link`)
      .set('Authorization', `Bearer ${operator}`)
      .send({ tenant_id: seed.A.tenantId, distributor_code: 'E2E-MD' });
    const linkB = await request(ctx.http)
      .post(`/v1/platform/distributor-accounts/${accountId}/link`)
      .set('Authorization', `Bearer ${operator}`)
      .send({ tenant_id: seed.B.tenantId, distributor_code: 'E2E-MD' });
    expect(linkA.status).toBe(201);
    expect(linkB.status).toBe(201);
    distributorA = linkA.body.distributor_id as string;
    distributorB = linkB.body.distributor_id as string;
    expect(distributorA).not.toBe(distributorB);

    // One imported shop per tenant, so every tenant has a second membership.
    // The names are unique per run: the q filter test matches exactly one
    // shop even against earlier runs' rows.
    const shopAName = `E2E MD Shop A ${uniqueRun()}`;
    const shopBName = `E2E MD Shop B ${uniqueRun()}`;
    fixtureShopNames.A = shopAName;
    fixtureShopNames.B = shopBName;
    shopAPhone = uniquePhone();
    const importA = await request(ctx.http)
      .post('/v1/shops/imports')
      .set('Authorization', `Bearer ${adminA}`)
      .attach('file', Buffer.from(`shop_name,phone,channel,outlet_type\n${shopAName},${shopAPhone},GT,SHOP\n`, 'utf8'), { filename: 'md-shop-a.csv', contentType: 'text/csv' });
    expect(importA.status).toBe(202);
    const importB = await request(ctx.http)
      .post('/v1/shops/imports')
      .set('Authorization', `Bearer ${adminB}`)
      .attach('file', Buffer.from(`shop_name,phone,channel,outlet_type\n${shopBName},${uniquePhone()},GT,SHOP\n`, 'utf8'), { filename: 'md-shop-b.csv', contentType: 'text/csv' });
    expect(importB.status).toBe(202);
    // Look the fixtures up by their unique names through the q filter: the
    // unfiltered page holds the OLDEST 20 shops and earlier runs can have
    // pushed past it.
    const lookupA = await request(ctx.http).get(`/v1/shops?q=${encodeURIComponent(shopAName)}`).set('Authorization', `Bearer ${adminA}`);
    expect(lookupA.status).toBe(200);
    expect(lookupA.body.items.length).toBe(1);
    shopAMembership = (lookupA.body.items[0] as { membership_id: string }).membership_id;
    const lookupB = await request(ctx.http).get(`/v1/shops?q=${encodeURIComponent(shopBName)}`).set('Authorization', `Bearer ${adminB}`);
    expect(lookupB.status).toBe(200);
    expect(lookupB.body.items.length).toBe(1);
    shopBMembership = (lookupB.body.items[0] as { membership_id: string }).membership_id;
    expect(shopAMembership).toBeTruthy();
    expect(shopBMembership).toBeTruthy();

    // One mapping per tenant on the imported shops.
    mappingACode = `E2E-MD-${uniqueRun()}`;
    const mappingA = await request(ctx.http)
      .post('/v1/shops/mappings')
      .set('Authorization', `Bearer ${adminA}`)
      .send({ distributor_id: distributorA, customer_code: mappingACode, membership_id: shopAMembership });
    expect(mappingA.status).toBe(201);
    mappingAId = mappingA.body.mapping_id as string;
    const mappingB = await request(ctx.http)
      .post('/v1/shops/mappings')
      .set('Authorization', `Bearer ${adminB}`)
      .send({ distributor_id: distributorB, customer_code: `E2E-MD-${uniqueRun()}`, membership_id: shopBMembership });
    expect(mappingB.status).toBe(201);
    mappingBId = mappingB.body.mapping_id as string;

    // One owned sku per tenant.
    skuA = `E2E-MD-SKU-${uniqueRun()}`;
    skuB = `E2E-MD-SKU-${uniqueRun()}`;
    const ownA = await request(ctx.http)
      .post('/v1/skus/ownership')
      .set('Authorization', `Bearer ${adminA}`)
      .send({ sku: skuA, name: 'E2E MD Sku A', owned: true });
    const ownB = await request(ctx.http)
      .post('/v1/skus/ownership')
      .set('Authorization', `Bearer ${adminB}`)
      .send({ sku: skuB, name: 'E2E MD Sku B', owned: true });
    expect(ownA.status).toBe(201);
    expect(ownB.status).toBe(201);
  }, 60000);

  afterAll(async () => {
    await ctx.close();
  }, TIMEOUT);

  describe('shops (GET /v1/shops, PATCH /v1/shops/{id})', () => {
    it('the shop list is tenant-scoped: A sees its shops, never tenant B rows', async () => {
      // Page through the whole list (earlier runs accumulate rows): every
      // page must hold only tenant A memberships.
      const ids: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 50; page += 1) {
        const response = await request(ctx.http)
          .get(`/v1/shops?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
          .set('Authorization', `Bearer ${adminA}`);
        expect(response.status).toBe(200);
        ids.push(...(response.body.items as { membership_id: string }[]).map((entry) => entry.membership_id));
        if (!response.body.next_cursor) {
          break;
        }
        cursor = response.body.next_cursor as string;
      }
      expect(ids).toContain(seed.A.membershipId);
      expect(ids).toContain(shopAMembership);
      expect(ids).not.toContain(seed.B.membershipId);
      expect(ids).not.toContain(shopBMembership);
    }, TIMEOUT);

    it('the q and status filters narrow the page', async () => {
      const byName = await request(ctx.http).get(`/v1/shops?q=${encodeURIComponent(fixtureShopNames.A)}`).set('Authorization', `Bearer ${adminA}`);
      expect(byName.body.items.length).toBe(1);
      expect(byName.body.items[0].name).toBe(fixtureShopNames.A);

      const byStatus = await request(ctx.http).get('/v1/shops?status=ACTIVE').set('Authorization', `Bearer ${adminA}`);
      expect((byStatus.body.items as { status: string }[]).every((entry) => entry.status === 'ACTIVE')).toBe(true);
    }, TIMEOUT);

    it('PATCH of another tenant membership is NOT_FOUND and writes nothing', async () => {
      const response = await request(ctx.http)
        .patch(`/v1/shops/${seed.B.membershipId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ status: 'BLOCKED' });
      expect(response.status).toBe(404);
      expect(asEnvelope(response.body).code).toBe('NOT_FOUND');

      const bView = await request(ctx.http).get('/v1/shops?status=BLOCKED').set('Authorization', `Bearer ${adminB}`);
      expect((bView.body.items as { membership_id: string }[]).some((entry) => entry.membership_id === seed.B.membershipId)).toBe(false);
    }, TIMEOUT);

    it('PATCH of the own membership changes status and restores it (REAL write on own rows)', async () => {
      const blocked = await request(ctx.http)
        .patch(`/v1/shops/${shopAMembership}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ status: 'BLOCKED' });
      expect(blocked.status).toBe(200);
      expect(blocked.body.membership.status).toBe('BLOCKED');

      const restored = await request(ctx.http)
        .patch(`/v1/shops/${shopAMembership}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ status: 'ACTIVE' });
      expect(restored.status).toBe(200);
      expect(restored.body.membership.status).toBe('ACTIVE');
    }, TIMEOUT);

    it('PATCH with a status outside ACTIVE|BLOCKED is RULE_INVALID', async () => {
      const response = await request(ctx.http)
        .patch(`/v1/shops/${shopAMembership}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ status: 'CLOSED' });
      expect(response.status).toBe(422);
      expect(asEnvelope(response.body).code).toBe('RULE_INVALID');
    }, TIMEOUT);
  });

  describe('membership imports (POST/GET /v1/shops/imports)', () => {
    it('a CSV import reports per-row errors and the created count on the follow-up GET', async () => {
      const phone = uniquePhone();
      const uploaded = await request(ctx.http)
        .post('/v1/shops/imports')
        .set('Authorization', `Bearer ${adminA}`)
        .attach('file', Buffer.from(`shop_name,phone,channel,outlet_type\nE2E Import OK,${phone},GT,SHOP\nE2E Import Bad,,GT,SHOP\n`, 'utf8'), { filename: 'md-import.csv', contentType: 'text/csv' });
      expect(uploaded.status).toBe(202);
      expect(typeof uploaded.body.import_id).toBe('string');

      const status = await request(ctx.http)
        .get(`/v1/shops/imports/${uploaded.body.import_id}`)
        .set('Authorization', `Bearer ${adminA}`);
      expect(status.status).toBe(200);
      expect(status.body.status).toBe('COMPLETED');
      expect(status.body.created).toBe(1);
      expect(status.body.errors.length).toBe(1);
      expect(status.body.errors[0].row).toBe(2);
      expect(status.body.errors[0].issue).toContain('phone is required');
    }, TIMEOUT);

    it('a file that is neither Excel nor CSV is FORMAT_UNSUPPORTED', async () => {
      const response = await request(ctx.http)
        .post('/v1/shops/imports')
        .set('Authorization', `Bearer ${adminA}`)
        .attach('file', Buffer.from('not a spreadsheet', 'utf8'), { filename: 'md-import.txt', contentType: 'text/plain' });
      expect(response.status).toBe(422);
      expect(asEnvelope(response.body).code).toBe('FORMAT_UNSUPPORTED');
    }, TIMEOUT);

    it('the import run never leaks to another tenant (NOT_FOUND), and an unknown id is NOT_FOUND', async () => {
      const uploaded = await request(ctx.http)
        .post('/v1/shops/imports')
        .set('Authorization', `Bearer ${adminA}`)
        .attach('file', Buffer.from(`shop_name,phone,channel,outlet_type\nE2E Import A Only,${uniquePhone()},GT,SHOP\n`, 'utf8'), { filename: 'md-import-a.csv', contentType: 'text/csv' });
      expect(uploaded.status).toBe(202);

      const foreign = await request(ctx.http)
        .get(`/v1/shops/imports/${uploaded.body.import_id}`)
        .set('Authorization', `Bearer ${adminB}`);
      expect(foreign.status).toBe(404);
      expect(asEnvelope(foreign.body).code).toBe('NOT_FOUND');

      const unknown = await request(ctx.http)
        .get(`/v1/shops/imports/${crypto.randomUUID()}`)
        .set('Authorization', `Bearer ${adminA}`);
      expect(unknown.status).toBe(404);
      expect(asEnvelope(unknown.body).code).toBe('NOT_FOUND');
    }, TIMEOUT);

    it('a TM_MAKER cannot start an import (ROLE_REQUIRED)', async () => {
      const response = await request(ctx.http)
        .post('/v1/shops/imports')
        .set('Authorization', `Bearer ${makerA}`)
        .attach('file', Buffer.from('shop_name,phone\nx,+849000000001\n', 'utf8'), { filename: 'md-import-maker.csv', contentType: 'text/csv' });
      expect(response.status).toBe(403);
      expect(asEnvelope(response.body).code).toBe('ROLE_REQUIRED');
    }, TIMEOUT);
  });

  describe('distributor customer-code mappings (GET/POST /v1/shops/mappings)', () => {
    it('the mapping list is tenant-scoped', async () => {
      const aList = await request(ctx.http).get('/v1/shops/mappings').set('Authorization', `Bearer ${adminA}`);
      expect(aList.status).toBe(200);
      const aIds = (aList.body.items as { mapping_id: string }[]).map((entry) => entry.mapping_id);
      expect(aIds).toContain(mappingAId);
      expect(aIds).not.toContain(mappingBId);

      const bList = await request(ctx.http).get('/v1/shops/mappings').set('Authorization', `Bearer ${adminB}`);
      const bIds = (bList.body.items as { mapping_id: string }[]).map((entry) => entry.mapping_id);
      expect(bIds).toContain(mappingBId);
      expect(bIds).not.toContain(mappingAId);
    }, TIMEOUT);

    it('a duplicate natural key is MAPPING_EXISTS; the response carries requeued_lines', async () => {
      const duplicate = await request(ctx.http)
        .post('/v1/shops/mappings')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ distributor_id: distributorA, customer_code: mappingACode, membership_id: shopAMembership });
      expect(duplicate.status).toBe(409);
      expect(asEnvelope(duplicate.body).code).toBe('MAPPING_EXISTS');

      const fresh = await request(ctx.http)
        .post('/v1/shops/mappings')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ distributor_id: distributorA, customer_code: `E2E-MD-${uniqueRun()}`, membership_id: shopAMembership });
      expect(fresh.status).toBe(201);
      expect(fresh.body.requeued_lines).toBe(0);
    }, TIMEOUT);

    it('a mapping with another tenant distributor or membership is NOT_FOUND', async () => {
      const foreignDistributor = await request(ctx.http)
        .post('/v1/shops/mappings')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ distributor_id: distributorB, customer_code: `E2E-MD-${uniqueRun()}`, membership_id: shopAMembership });
      expect(foreignDistributor.status).toBe(404);
      expect(asEnvelope(foreignDistributor.body).code).toBe('NOT_FOUND');

      const foreignMembership = await request(ctx.http)
        .post('/v1/shops/mappings')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ distributor_id: distributorA, customer_code: `E2E-MD-${uniqueRun()}`, membership_id: shopBMembership });
      expect(foreignMembership.status).toBe(404);
      expect(asEnvelope(foreignMembership.body).code).toBe('NOT_FOUND');
    }, TIMEOUT);
  });

  describe('sku ownership (GET/POST /v1/skus/ownership)', () => {
    it('the ownership list is tenant-scoped', async () => {
      const aList = await request(ctx.http).get('/v1/skus/ownership').set('Authorization', `Bearer ${adminA}`);
      expect(aList.status).toBe(200);
      const aSkus = (aList.body.items as { sku: string }[]).map((entry) => entry.sku);
      expect(aSkus).toContain(skuA);
      expect(aSkus).not.toContain(skuB);

      const bList = await request(ctx.http).get('/v1/skus/ownership').set('Authorization', `Bearer ${adminB}`);
      const bSkus = (bList.body.items as { sku: string }[]).map((entry) => entry.sku);
      expect(bSkus).toContain(skuB);
      expect(bSkus).not.toContain(skuA);
    }, TIMEOUT);

    it('claiming a sku another tenant owns is SKU_OWNED_BY_OTHER without naming that tenant', async () => {
      const response = await request(ctx.http)
        .post('/v1/skus/ownership')
        .set('Authorization', `Bearer ${adminB}`)
        .send({ sku: skuA, owned: true });
      expect(response.status).toBe(409);
      const envelope = asEnvelope(response.body);
      expect(envelope.code).toBe('SKU_OWNED_BY_OTHER');
      expect(JSON.stringify(envelope)).not.toContain(seed.A.code);
      expect(JSON.stringify(envelope)).not.toContain('Mia');
    }, TIMEOUT);

    it('re-claiming the own sku is a no-op and relinquishing closes the row', async () => {
      const again = await request(ctx.http)
        .post('/v1/skus/ownership')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ sku: skuA, owned: true });
      expect(again.status).toBe(201);
      expect(again.body.tenant_owned).toBe(true);

      const relinquish = await request(ctx.http)
        .post('/v1/skus/ownership')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ sku: skuA, owned: false });
      expect(relinquish.status).toBe(201);
      expect(relinquish.body.tenant_owned).toBe(false);

      // B can claim it now that A relinquished, then gives it back for reruns.
      const claimedByB = await request(ctx.http)
        .post('/v1/skus/ownership')
        .set('Authorization', `Bearer ${adminB}`)
        .send({ sku: skuA, owned: true });
      expect(claimedByB.status).toBe(201);
      expect(claimedByB.body.tenant_owned).toBe(true);
      const backToA = await request(ctx.http)
        .post('/v1/skus/ownership')
        .set('Authorization', `Bearer ${adminB}`)
        .send({ sku: skuA, owned: false });
      expect(backToA.body.tenant_owned).toBe(false);
      const reclaimed = await request(ctx.http)
        .post('/v1/skus/ownership')
        .set('Authorization', `Bearer ${adminA}`)
        .send({ sku: skuA, owned: true });
      expect(reclaimed.body.tenant_owned).toBe(true);
    }, TIMEOUT);
  });

  describe('route plans (GET/PUT /v1/routes/{rep_id})', () => {
    const visitDate = '2026-11-20';

    /**
     * The PUT view echoes the submitted YYYY-MM-DD string; the GET row read
     * hands back the postgres date as a JS Date serialized to ISO (local
     * midnight in Asia/Ho_Chi_Minh, so the UTC string sits at 17:00 the day
     * before). Both normalize to the same business date.
     */
    const asBusinessDate = (value: string): string => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return value;
      }
      return new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    };

    it('PUT upserts the plan for a rep of the tenant; GET returns it', async () => {
      const put = await request(ctx.http)
        .put(`/v1/routes/${seed.A.makerId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ days: [{ visit_date: visitDate, membership_ids: [shopAMembership] }] });
      expect(put.status).toBe(200);
      expect(put.body.rep_id).toBe(seed.A.makerId);
      expect(put.body.days[0]).toEqual({ visit_date: visitDate, membership_ids: [shopAMembership] });

      const get = await request(ctx.http).get(`/v1/routes/${seed.A.makerId}`).set('Authorization', `Bearer ${adminA}`);
      expect(get.status).toBe(200);
      expect((get.body.days as { visit_date: string }[]).some((day) => asBusinessDate(day.visit_date) === visitDate)).toBe(true);
    }, TIMEOUT);

    it('another tenant sees an empty route list for the same rep, and a foreign rep is NOT_FOUND on PUT', async () => {
      // B reads the route of the rep that belongs to A: empty list, no rows leak.
      const bView = await request(ctx.http).get(`/v1/routes/${seed.A.makerId}`).set('Authorization', `Bearer ${adminB}`);
      expect(bView.status).toBe(200);
      expect(bView.body.days).toEqual([]);

      // A PUTs through a rep that only exists in B: NOT_FOUND.
      const foreignRep = await request(ctx.http)
        .put(`/v1/routes/${seed.B.makerId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ days: [{ visit_date: visitDate, membership_ids: [shopAMembership] }] });
      expect(foreignRep.status).toBe(404);
      expect(asEnvelope(foreignRep.body).code).toBe('NOT_FOUND');
    }, TIMEOUT);

    it('membership ids from another tenant are a validation failure, never a 404 leak', async () => {
      const response = await request(ctx.http)
        .put(`/v1/routes/${seed.A.makerId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ days: [{ visit_date: visitDate, membership_ids: [shopBMembership] }] });
      expect(response.status).toBe(422);
      expect(asEnvelope(response.body).code).toBe('RULE_INVALID');
    }, TIMEOUT);

    it('a malformed day payload is RULE_INVALID', async () => {
      const response = await request(ctx.http)
        .put(`/v1/routes/${seed.A.makerId}`)
        .set('Authorization', `Bearer ${adminA}`)
        .send({ days: [{ visit_date: 'not-a-date', membership_ids: [shopAMembership] }] });
      expect(response.status).toBe(422);
      expect(asEnvelope(response.body).code).toBe('RULE_INVALID');
    }, TIMEOUT);
  });
});
