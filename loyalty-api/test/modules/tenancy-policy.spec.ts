import { describe, expect, it } from 'vitest';
import {
  AccentContrastFailedError,
  RuleInvalidError,
  SettingsPatch,
  validatePolicyPatch,
  validateSettingsPatch,
} from '../../src/modules/tenancy/tenant-settings.service';

/** The ranges are the plan Facts: each policy value rejects outside its range. */
describe('policy value range validation', () => {
  const cases: { key: string; low: number; high: number }[] = [
    { key: 'daily_redemption_limit', low: 0, high: 21 },
    { key: 'negative_balance_case_days', low: 6, high: 91 },
    { key: 'unmapped_retention_days', low: 6, high: 91 },
    { key: 'return_age_limit_days', low: 29, high: 366 },
    { key: 'earn_queue_concurrency', low: 0, high: 9 },
  ];

  for (const testCase of cases) {
    it(`refuses ${testCase.key} below its minimum and above its maximum`, () => {
      expect(() => validatePolicyPatch({ [testCase.key]: testCase.low })).toThrow(RuleInvalidError);
      expect(() => validatePolicyPatch({ [testCase.key]: testCase.high })).toThrow(RuleInvalidError);
    });
  }

  it('accepts every default inside its range', () => {
    expect(() =>
      validatePolicyPatch({
        daily_redemption_limit: 3,
        negative_balance_case_days: 30,
        unmapped_retention_days: 30,
        return_age_limit_days: 180,
        price_tolerance_vnd: 1000,
        earn_queue_concurrency: 2,
      }),
    ).not.toThrow();
  });

  it('refuses a non-integer for an integer value and a negative tolerance', () => {
    expect(() => validatePolicyPatch({ daily_redemption_limit: 1.5 })).toThrow(/must be an integer/);
    expect(() => validatePolicyPatch({ price_tolerance_vnd: -1 })).toThrow(RuleInvalidError);
  });

  it('refuses a non-number and an unknown key', () => {
    expect(() => validatePolicyPatch({ daily_redemption_limit: '3' as unknown as number })).toThrow(/must be a number/);
    try {
      validatePolicyPatch({ mystery_value: 1 });
      expect.fail('unknown keys must be refused');
    } catch (error) {
      expect(error).toBeInstanceOf(RuleInvalidError);
      expect((error as RuleInvalidError).issues).toEqual([{ field: 'mystery_value', issue: 'unknown policy value' }]);
    }
  });

  it('collects every failing field into one RULE_INVALID with details', () => {
    try {
      validatePolicyPatch({ daily_redemption_limit: 0, return_age_limit_days: 0 });
      expect.fail('out-of-range values must be refused');
    } catch (error) {
      expect((error as RuleInvalidError).issues).toEqual([
        { field: 'daily_redemption_limit', issue: 'must be between 1 and 20' },
        { field: 'return_age_limit_days', issue: 'must be between 30 and 365' },
      ]);
      expect((error as RuleInvalidError & { apiCode: string }).apiCode).toBe('RULE_INVALID');
    }
  });
});

describe('the settings patch gate', () => {
  it('refuses unknown top-level keys before any write', () => {
    try {
      validateSettingsPatch({ mystery_key: 1 } as unknown as SettingsPatch);
      expect.fail('unknown keys must be refused');
    } catch (error) {
      expect((error as RuleInvalidError).issues).toEqual([{ field: 'mystery_key', issue: 'unknown settings key' }]);
    }
  });

  it('refuses a patch whose branding accent fails the contrast gate', () => {
    expect(() => validateSettingsPatch({ branding: { accent: '#f2a7c3' } })).toThrow(AccentContrastFailedError);
  });

  it('accepts a patch with a passing accent and in-range limits', () => {
    expect(() =>
      validateSettingsPatch({ branding: { accent: '#b8336a' }, limits: { daily_redemption_limit: 5 } }),
    ).not.toThrow();
  });

  it('runs the policy ranges on the limits block', () => {
    expect(() => validateSettingsPatch({ limits: { earn_queue_concurrency: 99 } })).toThrow(RuleInvalidError);
  });
});
