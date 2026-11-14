import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EventPublisher, createEventPublisher, EventSender } from '../../src/common/events/publish';
import { uuidv7 } from '../../src/common/tenancy/tenant-context';
import { CampaignsService } from '../../src/modules/campaigns/campaigns.service';
import { SimulationService } from '../../src/modules/campaigns/simulation.service';
import { LedgerService } from '../../src/modules/ledger/ledger.service';
import { bootLedgerHarness, createIsolatedTenant, destroyHarness, IsolatedLedger } from '../ledger/harness';
import { StagedLine } from '../../src/modules/rule-engine/types';

/**
 * The simulation suite (plan 03-03, api.md section 7): the shape over a
 * sample period through the real rule engine, and PERIOD_TOO_LONG past 92
 * days. The sample lines are caller-supplied in phase 3 (the read-replica
 * staged_line read arrives with phase 4).
 */

const TIMEOUT = 120000;

function sampleLines(): StagedLine[] {
  return [
    { lineId: 's1', lineNo: 1, skuId: 'SKU-A', quantity: 2, preTaxAmount: 1_000_000, channel: 'GT', outletType: 'SHOP', territory: 'HCM', distributorCode: 'DLV' },
    { lineId: 's2', lineNo: 2, skuId: 'SKU-B', quantity: 1, preTaxAmount: 500_000, channel: 'GT', outletType: 'SHOP', territory: 'HCM', distributorCode: 'DLV' },
  ];
}

describe('simulation (compose database, isolated fixture)', () => {
  let harness: Awaited<ReturnType<typeof bootLedgerHarness>>;
  let fixture: IsolatedLedger;
  let campaigns: CampaignsService;
  let simulation: SimulationService;
  let campaignId: string;

  beforeAll(async () => {
    harness = await bootLedgerHarness();
    fixture = await createIsolatedTenant(harness);
    const sends: { name: string; data: unknown }[] = [];
    const sender: EventSender = { send: async (name, data) => (sends.push({ name, data }), 'job-id') };
    const publisher: EventPublisher = createEventPublisher(sender);
    const ledger = new LedgerService(publisher);
    campaigns = new CampaignsService(harness.db, ledger, publisher);
    simulation = new SimulationService(harness.db, campaigns);

    const created = await campaigns.createCampaign(fixture.tenantId, fixture.makerId, {
      name: 'Simulation spec campaign',
      period: { starts_on: '2026-01-01', ends_on: '2027-12-31' },
      scope: {},
      rules: [
        { kind: 'FIXED_RATE', pointsPerAmount: 1, amountUnit: 10000 },
        { kind: 'SKU_BONUS', skuIds: ['SKU-A'], pointsPerUnit: 10 },
        { kind: 'TIER_MULTIPLIER', multipliers: { THANH_VIEN: 1.0, BAC: 1.1, VANG: 1.2, KIM_CUONG: 1.5 } },
      ],
      stacking: false,
      budget: 1000,
    });
    campaignId = created.campaign_id;
  }, TIMEOUT);

  afterAll(async () => {
    await destroyHarness(harness);
  });

  it('aggregates shops, lines, points_total, by_rule and sample explanations over the sample period', async () => {
    const result = await simulation.simulate(fixture.tenantId, campaignId, {
      invoice_from: '2026-11-01',
      invoice_to: '2026-11-30',
      samples: [
        { invoiceDate: '2026-11-10', membershipId: fixture.membershipId, tierOnInvoiceDate: 'BAC', lines: sampleLines() },
      ],
    });
    expect(result.shops).toBe(1);
    expect(result.lines).toBe(2);
    // FIXED_RATE: floor(1,000,000/10,000) + floor(500,000/10,000) = 150; SKU_BONUS 2 x 10 = 20; x1.1 -> floor(170 * 1.1) = 187.
    expect(result.points_total).toBe(187);
    expect(result.by_rule.some((entry) => entry.rule === 'FIXED_RATE')).toBe(true);
    expect(result.by_rule.some((entry) => entry.rule === 'SKU_BONUS')).toBe(true);
    expect(result.sample_explanations.length).toBeGreaterThan(0);
    expect(result.budget_used_pct).toBeGreaterThan(0);
  }, TIMEOUT);

  it('a period longer than 92 days is PERIOD_TOO_LONG', async () => {
    await expect(
      simulation.simulate(fixture.tenantId, campaignId, {
        invoice_from: '2026-01-01',
        invoice_to: '2026-06-01',
        samples: [],
      }),
    ).rejects.toMatchObject({ apiCode: 'PERIOD_TOO_LONG' });
  }, TIMEOUT);
});
