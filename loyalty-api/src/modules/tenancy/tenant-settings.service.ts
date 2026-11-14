import { Inject, Injectable } from '@nestjs/common';
import { CompiledQuery, sql } from 'kysely';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, KyselyTx, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';
import { apiError } from '../shared/api-boundary';
import { forProvider } from '../ledger/accounts';

/**
 * Tenant settings (api.md section 13, spec src/modules/tenancy): the
 * settings row and its view, the branding contrast gate over the OKLCH
 * ladder from tokens-map.md section 3, and the policy value ranges from
 * the plan Facts. Settings changes land only through the maker-checker
 * approval in staff.service; this service owns the settings table and the
 * pure decision logic.
 */

/** Thrown when an accent fails any of the three required contrast pairs. */
export class AccentContrastFailedError extends Error {
  constructor(public readonly failingPairs: readonly { name: string; ratio: number; min: number }[]) {
    super(
      `accent fails the contrast gate: ${failingPairs
        .map((pair) => `${pair.name} ${pair.ratio.toFixed(2)}:1 < ${pair.min}:1`)
        .join(', ')}`,
    );
    this.name = 'AccentContrastFailedError';
    return Object.assign(this, apiError(422, 'ACCENT_CONTRAST_FAILED', failingPairs.map((pair) => ({
      field: pair.name,
      issue: `${pair.ratio.toFixed(2)}:1 is below the required ${pair.min}:1`,
    }))));
  }
}

/** Thrown when a settings patch holds a value outside its range or an unknown key. */
export class RuleInvalidError extends Error {
  constructor(public readonly issues: readonly { field: string; issue: string }[]) {
    super(`settings rejected: ${issues.map((issue) => `${issue.field}: ${issue.issue}`).join('; ')}`);
    this.name = 'RuleInvalidError';
    return Object.assign(this, apiError(422, 'RULE_INVALID', issues));
  }
}

/** Thrown when the settings row does not exist for the tenant. */
export class SettingsNotFoundError extends Error {
  constructor() {
    super('no settings row exists for this tenant');
    this.name = 'SettingsNotFoundError';
    return Object.assign(this, apiError(404, 'NOT_FOUND'));
  }
}

/* ------------------------------------------------------------------ */
/* The OKLCH accent ladder and the WCAG contrast gate (tokens-map.md). */
/* ------------------------------------------------------------------ */

const HEX_PATTERN = /^#[0-9a-f]{6}$/;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((value) => value / 255) as [number, number, number];
}

function rgbToHex(rgb: readonly number[]): string {
  const channel = (value: number) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`;
}

function linearise(value: number): number {
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

function delinearise(value: number): number {
  return value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

function srgbToOklab(rgb: readonly number[]): [number, number, number] {
  const [r, g, b] = rgb.map(linearise);
  const l = 0.4122214708 * r + 0.5363325463 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const lPrime = Math.cbrt(l);
  const mPrime = Math.cbrt(m);
  const sPrime = Math.cbrt(s);
  return [
    0.2104542553 * lPrime + 0.793617785 * mPrime - 0.0040720468 * sPrime,
    1.9779984951 * lPrime - 2.428592205 * mPrime + 0.4505937099 * sPrime,
    0.0259040371 * lPrime + 0.7827717662 * mPrime - 0.808675766 * sPrime,
  ];
}

function oklabToSrgb(lab: readonly number[]): [number, number, number] {
  const [L, a, b] = lab;
  const lPrime = L + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = L - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = L - 0.0894841775 * a - 1.291485548 * b;
  const l = lPrime ** 3;
  const m = mPrime ** 3;
  const s = sPrime ** 3;
  return [
    delinearise(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    delinearise(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    delinearise(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/**
 * Brings a derived colour into sRGB by lowering C with L and H kept
 * (tokens-map.md section 3), converging on the gamut edge.
 */
function gamutFit(L: number, C: number, H: number): [number, number, number] {
  let low = 0;
  let high = C;
  for (let step = 0; step < 30; step += 1) {
    const mid = (low + high) / 2;
    const rgb = oklabToSrgb([L, mid * Math.cos(H), mid * Math.sin(H)]);
    const inGamut = rgb.every((value) => value >= 0 && value <= 1);
    if (inGamut) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return oklabToSrgb([L, low * Math.cos(H), low * Math.sin(H)]);
}

export interface AccentLadder {
  readonly accent: string;
  readonly hover: string;
  readonly active: string;
  readonly tint: string;
  readonly tint_ink: string;
  readonly tint_border: string;
}

/** Derives the six accent tokens from the tenant hex per tokens-map.md section 3. */
export function deriveLadder(hex: string): AccentLadder {
  const [L, a, b] = srgbToOklab(hexToRgb(hex));
  const C = Math.hypot(a, b);
  const H = Math.atan2(b, a);
  return {
    accent: rgbToHex(hexToRgb(hex)),
    hover: rgbToHex(gamutFit(L - 0.05, C, H)),
    active: rgbToHex(gamutFit(L - 0.1, C, H)),
    tint: rgbToHex(gamutFit(0.97, 0.02, H)),
    tint_ink: rgbToHex(gamutFit(0.3, Math.min(C, 0.12), H)),
    tint_border: rgbToHex(gamutFit(0.87, Math.min(C, 0.06), H)),
  };
}

/** WCAG 2.x relative luminance. */
function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(linearise);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const a = relativeLuminance(hexA);
  const b = relativeLuminance(hexB);
  const [lighter, darker] = a >= b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
}

export const CONTRAST_PAIRS = [
  { name: 'WHITE_ON_ACCENT', min: 4.5 },
  { name: 'ACCENT_ON_WHITE', min: 3 },
  { name: 'TINT_INK_ON_TINT', min: 4.5 },
] as const;

export type ContrastPairName = (typeof CONTRAST_PAIRS)[number]['name'];

export interface ContrastPairResult {
  readonly name: ContrastPairName;
  readonly ratio: number;
  readonly min: number;
  readonly pass: boolean;
}

export interface AccentContrastCheck {
  readonly pairs: readonly ContrastPairResult[];
  readonly derived: Omit<AccentLadder, 'accent'>;
}

/** The ratio rounded the way api.md reports it (two decimals). */
function roundRatio(ratio: number): number {
  return Math.round(ratio * 100) / 100;
}

export function isValidAccentHex(accent: string): boolean {
  return HEX_PATTERN.test(accent);
}

/**
 * The three-pair gate: white on the accent at least 4.5:1, the accent on
 * white at least 3:1, the tint ink on the tint at least 4.5:1. All three
 * must pass before a branding change can be submitted.
 */
export function checkAccentContrast(accent: string): AccentContrastCheck {
  if (!isValidAccentHex(accent)) {
    throw new RuleInvalidError([{ field: 'accent', issue: 'must be a #rrggbb hex colour' }]);
  }
  const ladder = deriveLadder(accent);
  const white = '#ffffff';
  const ratios: Record<ContrastPairName, number> = {
    WHITE_ON_ACCENT: contrastRatio(white, ladder.accent),
    ACCENT_ON_WHITE: contrastRatio(ladder.accent, white),
    TINT_INK_ON_TINT: contrastRatio(ladder.tint_ink, ladder.tint),
  };
  const pairs = CONTRAST_PAIRS.map((pair) => ({
    name: pair.name,
    ratio: roundRatio(ratios[pair.name]),
    min: pair.min,
    pass: ratios[pair.name] >= pair.min,
  }));
  return {
    pairs,
    derived: { hover: ladder.hover, active: ladder.active, tint: ladder.tint, tint_ink: ladder.tint_ink, tint_border: ladder.tint_border },
  };
}

/** Throws AccentContrastFailedError listing every failing pair, or returns the check. */
export function assertAccentPasses(accent: string): AccentContrastCheck {
  const check = checkAccentContrast(accent);
  const failing = check.pairs.filter((pair) => !pair.pass);
  if (failing.length > 0) {
    throw new AccentContrastFailedError(failing);
  }
  return check;
}

/* ------------------------------------------------------------------ */
/* Policy values (plan Facts) and platform constants.                  */
/* ------------------------------------------------------------------ */

/**
 * The per-tenant policy values and their ranges (plan Facts; OQ 11
 * confirms the defaults). price_tolerance is stored as a VND amount in
 * the applied 0002 schema, so its range is nonnegative VND rather than
 * the percent form in the Facts table.
 */
export const POLICY_RANGES: Record<string, { min: number; max: number; integer: boolean }> = {
  daily_redemption_limit: { min: 1, max: 20, integer: true },
  negative_balance_case_days: { min: 7, max: 90, integer: true },
  unmapped_retention_days: { min: 7, max: 90, integer: true },
  return_age_limit_days: { min: 30, max: 365, integer: true },
  earn_queue_concurrency: { min: 1, max: 8, integer: true },
  price_tolerance_vnd: { min: 0, max: Number.MAX_SAFE_INTEGER, integer: false },
};

export const POLICY_KEYS = Object.keys(POLICY_RANGES);

/** Platform constants (plan Facts): not per tenant, served as constants. */
export const PLATFORM_CONSTANTS = {
  otp: { length_digits: 6, valid_seconds: 300, per_phone_per_15_minutes: 3, per_device_per_day: 10 },
  pin: { lockout_after_failures: 5, lock_minutes: 15 },
  checkin_gps_accuracy_m: 30,
  report_statement_timeout_s: 30,
  api_rate_limit: { requests_per_second_per_client: 50, burst: 100 },
  queue_alert: { depth_above: 10000, depth_minutes: 15, failed_jobs_per_hour: 50 },
} as const;

/** The settings row created with every tenant (spec section 6 defaults; OQ 11). */
export const DEFAULT_TENANT_SETTINGS = {
  channels: [] as string[],
  outlet_types: [] as string[],
  point_value_vnd: 1000,
  expiry_months: 12,
  tiers: [
    { code: 'THANH_VIEN', name: 'Thanh viên', min_points: 0, multiplier: 1.0 },
    { code: 'BAC', name: 'Bạc', min_points: 5000, multiplier: 1.1 },
    { code: 'VANG', name: 'Vàng', min_points: 20000, multiplier: 1.2 },
    { code: 'KIM_CUONG', name: 'Kim cương', min_points: 60000, multiplier: 1.5 },
  ],
  enabled_providers: [] as string[],
  feature_switches: { redemption_enabled: false },
  price_tolerance_vnd: 1000,
  unmapped_retention_days: 30,
  return_age_limit_days: 180,
  negative_balance_case_days: 30,
  daily_redemption_limit: 3,
  earn_queue_concurrency: 2,
};

/** Validates the policy values in a patch against their ranges. */
export function validatePolicyPatch(limits: Record<string, unknown>): void {
  const issues: { field: string; issue: string }[] = [];
  for (const [key, value] of Object.entries(limits)) {
    const range = POLICY_RANGES[key];
    if (!range) {
      issues.push({ field: key, issue: 'unknown policy value' });
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({ field: key, issue: 'must be a number' });
      continue;
    }
    if (range.integer && !Number.isInteger(value)) {
      issues.push({ field: key, issue: 'must be an integer' });
      continue;
    }
    if (value < range.min || value > range.max) {
      issues.push({ field: key, issue: `must be between ${range.min} and ${range.max}` });
    }
  }
  if (issues.length > 0) {
    throw new RuleInvalidError(issues);
  }
}

/* ------------------------------------------------------------------ */
/* The settings row, its api.md view and the accepted patch.           */
/* ------------------------------------------------------------------ */

/** The tenant_settings row as the applied 0002 migration stores it. */
export interface TenantSettingsRow {
  readonly tenant_id: string;
  readonly channels: string[];
  readonly outlet_types: string[];
  readonly point_value_vnd: string;
  readonly expiry_months: number;
  readonly tiers: { code: string; name: string; min_points: number; multiplier: number }[];
  readonly accent_hex: string;
  readonly logo_object_key: string | null;
  readonly app_display_name: string;
  readonly enabled_providers: string[];
  readonly feature_switches: Record<string, boolean>;
  readonly price_tolerance_vnd: string;
  readonly unmapped_retention_days: number;
  readonly return_age_limit_days: number;
  readonly negative_balance_case_days: number;
  readonly daily_redemption_limit: number;
  readonly earn_queue_concurrency: number;
  readonly settings_version: number;
}

/**
 * The api.md GET /v1/settings view. grace_days and stacking from the
 * api.md response have no applied 0002 column; they arrive with the
 * campaign tables in phase 3 and are omitted here.
 */
export function shapeSettings(row: TenantSettingsRow): Record<string, unknown> {
  return {
    channels: row.channels,
    outlet_types: row.outlet_types,
    point_value: row.point_value_vnd,
    expiry: row.expiry_months,
    tiers: row.tiers,
    branding: {
      accent: row.accent_hex,
      logo_object_key: row.logo_object_key,
      app_name: row.app_display_name,
    },
    partners: row.enabled_providers,
    features: row.feature_switches,
    limits: {
      daily_redemption_limit: row.daily_redemption_limit,
      negative_balance_case_days: row.negative_balance_case_days,
      unmapped_retention_days: row.unmapped_retention_days,
      return_age_limit_days: row.return_age_limit_days,
      price_tolerance_vnd: row.price_tolerance_vnd,
      earn_queue_concurrency: row.earn_queue_concurrency,
      api_rate_limit: PLATFORM_CONSTANTS.api_rate_limit,
    },
    settings_version: row.settings_version,
  };
}

/** The PUT /v1/settings body, already mapped to tenant_settings columns. */
export interface SettingsPatch {
  readonly channels?: string[];
  readonly outlet_types?: string[];
  readonly point_value?: number;
  readonly expiry?: number;
  readonly tiers?: { code: string; name: string; min_points: number; multiplier: number }[];
  readonly branding?: { accent?: string; logo_object_key?: string; app_name?: string };
  readonly partners?: string[];
  readonly features?: Record<string, boolean>;
  readonly limits?: Record<string, number>;
}

const PATCH_KEYS = ['channels', 'outlet_types', 'point_value', 'expiry', 'tiers', 'branding', 'partners', 'features', 'limits'] as const;

/**
 * Validates a settings patch at the moment it is submitted: unknown keys
 * and out-of-range policy values are RULE_INVALID, a branding accent
 * failing any pair is ACCENT_CONTRAST_FAILED. Runs before any write.
 */
export function validateSettingsPatch(patch: SettingsPatch): void {
  const issues: { field: string; issue: string }[] = [];
  for (const key of Object.keys(patch)) {
    if (!PATCH_KEYS.includes(key as (typeof PATCH_KEYS)[number])) {
      issues.push({ field: key, issue: 'unknown settings key' });
    }
  }
  if (issues.length > 0) {
    throw new RuleInvalidError(issues);
  }
  if (patch.limits) {
    validatePolicyPatch(patch.limits);
  }
  if (patch.branding?.accent !== undefined) {
    assertAccentPasses(patch.branding.accent);
  }
}

/** Maps a validated patch onto the tenant_settings columns. */
export function patchToColumns(patch: SettingsPatch): Record<string, unknown> {
  const columns: Record<string, unknown> = {};
  if (patch.channels !== undefined) columns.channels = patch.channels;
  if (patch.outlet_types !== undefined) columns.outlet_types = patch.outlet_types;
  if (patch.point_value !== undefined) columns.point_value_vnd = patch.point_value;
  if (patch.expiry !== undefined) columns.expiry_months = patch.expiry;
  if (patch.tiers !== undefined) columns.tiers = JSON.stringify(patch.tiers);
  if (patch.partners !== undefined) columns.enabled_providers = patch.partners;
  if (patch.features !== undefined) columns.feature_switches = JSON.stringify(patch.features);
  if (patch.limits !== undefined) {
    if (patch.limits.daily_redemption_limit !== undefined) columns.daily_redemption_limit = patch.limits.daily_redemption_limit;
    if (patch.limits.negative_balance_case_days !== undefined) columns.negative_balance_case_days = patch.limits.negative_balance_case_days;
    if (patch.limits.unmapped_retention_days !== undefined) columns.unmapped_retention_days = patch.limits.unmapped_retention_days;
    if (patch.limits.return_age_limit_days !== undefined) columns.return_age_limit_days = patch.limits.return_age_limit_days;
    if (patch.limits.price_tolerance_vnd !== undefined) columns.price_tolerance_vnd = patch.limits.price_tolerance_vnd;
    if (patch.limits.earn_queue_concurrency !== undefined) columns.earn_queue_concurrency = patch.limits.earn_queue_concurrency;
  }
  if (patch.branding !== undefined) {
    if (patch.branding.accent !== undefined) columns.accent_hex = patch.branding.accent;
    if (patch.branding.logo_object_key !== undefined) columns.logo_object_key = patch.branding.logo_object_key;
    if (patch.branding.app_name !== undefined) columns.app_display_name = patch.branding.app_name;
  }
  return columns;
}

interface RawQueryRow {
  readonly [column: string]: unknown;
}

async function selectOne(trx: KyselyTx, compiled: CompiledQuery): Promise<RawQueryRow | undefined> {
  const result = await trx.executeQuery(compiled);
  return result.rows[0] as RawQueryRow | undefined;
}

/**
 * Owns the tenant_settings row: the GET view, the branding check, and the
 * maker submission of settings changes. The approval lifecycle lives in
 * staff.service (identity module); applying an approved change comes back
 * here through applyApprovedChange.
 */
@Injectable()
export class TenantSettingsService {
  constructor(@Inject(APP_DB) private readonly db: KyselyDatabase) {}

  async getSettings(tenantId: string): Promise<Record<string, unknown>> {
    const row = await withTenantTransaction(this.db, tenantId, async (trx) =>
      selectOne(trx, sql`select * from tenant_settings where tenant_id = ${tenantId}`.compile(trx)),
    );
    if (!row) {
      throw new SettingsNotFoundError();
    }
    return shapeSettings(row as unknown as TenantSettingsRow);
  }

  /** POST /v1/settings/branding/check: reports the gate, never throws for a failing accent. */
  checkBranding(accent: string): AccentContrastCheck {
    return checkAccentContrast(accent);
  }

  async findSettings(tenantId: string): Promise<TenantSettingsRow | undefined> {
    const row = await withTenantTransaction(this.db, tenantId, async (trx) =>
      selectOne(trx, sql`select * from tenant_settings where tenant_id = ${tenantId}`.compile(trx)),
    );
    return row as TenantSettingsRow | undefined;
  }

  /**
   * PUT /v1/settings (maker): validates, writes the PENDING approval row
   * and the PROPOSE audit row carrying the payload, changes nothing until
   * a checker approves. The approval lifecycle lives in staff.service;
   * the payload lives in the PROPOSE audit row because the applied 0002
   * approval table has no payload column.
   */
  async submitSettingsChange(tenantId: string, makerId: string, patch: SettingsPatch, approvalId: string): Promise<{ approval_id: string }> {
    validateSettingsPatch(patch);
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const current = await selectOne(trx, sql`select settings_version from tenant_settings where tenant_id = ${tenantId}`.compile(trx));
      if (!current) {
        throw new SettingsNotFoundError();
      }
      // The approval's subject_version is the approval sequence for this
      // subject, not the settings row version: settings_version only
      // advances when a checker approves, so a second submission while one
      // is still PENDING (or after a rejection) would collide on the
      // approval table's UNIQUE constraint. Same pattern as the user
      // change submissions in staff.service.
      const versions = await selectOne(
        trx,
        sql`select coalesce(max(subject_version), 0) as top from approval
            where tenant_id = ${tenantId} and subject_type = 'TENANT_SETTINGS' and subject_id = ${tenantId}`.compile(trx),
      );
      const settingsVersion = ((versions?.top as number) ?? 0) + 1;
      await trx.executeQuery(
        sql`insert into approval (tenant_id, approval_id, subject_type, subject_id, subject_version, maker_id, status, created_by)
          values (${tenantId}, ${approvalId}, 'TENANT_SETTINGS', ${tenantId}, ${settingsVersion}, ${makerId}, 'PENDING', ${makerId})`.compile(trx),
      );
      await writeTenantAudit(trx, {
        tenantId,
        actorId: makerId,
        action: 'PROPOSE',
        subjectType: 'TENANT_SETTINGS',
        subjectId: tenantId,
        detail: { approval_id: approvalId, kind: 'TENANT_SETTINGS', change: patch, settings_version: settingsVersion },
      });
    });
    return { approval_id: approvalId };
  }

  /**
   * Applies an approved settings change: the columns, the settings_version
   * bump and the APPROVE audit row, on the checker's transaction. A
   * partner addition in the patch provisions one redeemed account per
   * newly enabled provider in the SAME transaction (schema.md account
   * provisioning; ON CONFLICT keeps a re-approved no-op harmless).
   * Called only by staff.service after the approval transition succeeded.
   */
  async applyApprovedChange(tenantId: string, checkerId: string, approvalId: string, patch: SettingsPatch): Promise<void> {
    const columns = patchToColumns(patch);
    await withTenantTransaction(this.db, tenantId, async (trx) => {
      const current = await selectOne(trx, sql`select settings_version, enabled_providers from tenant_settings where tenant_id = ${tenantId}`.compile(trx));
      if (!current) {
        throw new SettingsNotFoundError();
      }
      const nextVersion = (current.settings_version as number) + 1;
      await trx
        .updateTable('tenant_settings')
        .set({ ...columns, settings_version: nextVersion })
        .where('tenant_id', '=', tenantId)
        .execute();
      const currentProviders = (current.enabled_providers as string[] | null) ?? [];
      const addedProviders = ((columns.enabled_providers as string[] | undefined) ?? []).filter(
        (provider) => !currentProviders.includes(provider),
      );
      for (const provider of addedProviders) {
        await forProvider(trx, tenantId, provider);
      }
      await writeTenantAudit(trx, {
        tenantId,
        actorId: checkerId,
        action: 'APPROVE',
        subjectType: 'TENANT_SETTINGS',
        subjectId: tenantId,
        detail: { approval_id: approvalId, settings_version: nextVersion, providers_provisioned: addedProviders },
      });
    });
  }
}
