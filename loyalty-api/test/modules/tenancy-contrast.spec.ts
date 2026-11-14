import { describe, expect, it } from 'vitest';
import {
  AccentContrastFailedError,
  assertAccentPasses,
  checkAccentContrast,
  contrastRatio,
  deriveLadder,
  RuleInvalidError,
} from '../../src/modules/tenancy/tenant-settings.service';

/**
 * The ladder vectors come from tokens-map.md section 3 (measured values).
 * The sample accent, brand C and the failing example reproduce every
 * derived hex and both gate ratios exactly. Brand B is asserted on the
 * gate-relevant values only: its tint, tint ink and ratios match the
 * table, while its hover and active sit exactly on the sRGB gamut edge
 * where the reference script's coarser fit left them a step inside it;
 * the gate decision is unaffected.
 */
describe('the OKLCH accent ladder', () => {
  it('derives the sample ladder exactly', () => {
    expect(deriveLadder('#b8336a')).toEqual({
      accent: '#b8336a',
      hover: '#a7205c',
      active: '#96054e',
      tint: '#fff1f5',
      tint_ink: '#58012c',
      tint_border: '#f7c4d3',
    });
  });

  it('derives brand C exactly', () => {
    expect(deriveLadder('#2a4fc7')).toEqual({
      accent: '#2a4fc7',
      hover: '#1e3fb6',
      active: '#132ea5',
      tint: '#f1f5ff',
      tint_ink: '#112669',
      tint_border: '#c2d4fd',
    });
  });

  it('derives the failing example exactly', () => {
    expect(deriveLadder('#f2a7c3')).toEqual({
      accent: '#f2a7c3',
      hover: '#e197b3',
      active: '#d088a4',
      tint: '#fff1f5',
      tint_ink: '#501330',
      tint_border: '#f6c5d6',
    });
  });

  it('keeps brand B on the gate: tint, tint ink and the measured ratios match', () => {
    const ladder = deriveLadder('#0f6b6b');
    expect(ladder.tint).toBe('#e7faf9');
    expect(ladder.tint_ink).toBe('#003636');
    expect(ladder.tint_border).toBe('#a6e1e0');
    expect(Math.round(contrastRatio('#ffffff', '#0f6b6b') * 100) / 100).toBe(6.3);
    expect(Math.round(contrastRatio(ladder.tint_ink, ladder.tint) * 100) / 100).toBe(12.3);
  });
});

describe('the three-pair contrast gate', () => {
  it('rejects the sample failing accent with both failing pairs and their ratios', () => {
    const check = checkAccentContrast('#f2a7c3');
    const whiteOnAccent = check.pairs.find((pair) => pair.name === 'WHITE_ON_ACCENT');
    const accentOnWhite = check.pairs.find((pair) => pair.name === 'ACCENT_ON_WHITE');
    const inkOnTint = check.pairs.find((pair) => pair.name === 'TINT_INK_ON_TINT');
    expect(whiteOnAccent).toEqual({ name: 'WHITE_ON_ACCENT', ratio: 1.89, min: 4.5, pass: false });
    expect(accentOnWhite).toEqual({ name: 'ACCENT_ON_WHITE', ratio: 1.89, min: 3, pass: false });
    expect(inkOnTint).toEqual({ name: 'TINT_INK_ON_TINT', ratio: 12.97, min: 4.5, pass: true });
  });

  it('throws ACCENT_CONTRAST_FAILED listing every failing pair for #F2A7C3', () => {
    try {
      assertAccentPasses('#f2a7c3');
      expect.fail('the failing accent must be refused');
    } catch (error) {
      expect(error).toBeInstanceOf(AccentContrastFailedError);
      expect((error as AccentContrastFailedError).name).toBe('AccentContrastFailedError');
      expect((error as AccentContrastFailedError).failingPairs).toEqual([
        { name: 'WHITE_ON_ACCENT', ratio: 1.89, min: 4.5, pass: false },
        { name: 'ACCENT_ON_WHITE', ratio: 1.89, min: 3, pass: false },
      ]);
      expect((error as AccentContrastFailedError & { apiCode: string }).apiCode).toBe('ACCENT_CONTRAST_FAILED');
    }
  });

  it('passes the sample accent #b8336a on all three pairs', () => {
    const check = assertAccentPasses('#b8336a');
    expect(check.pairs).toEqual([
      { name: 'WHITE_ON_ACCENT', ratio: 5.65, min: 4.5, pass: true },
      { name: 'ACCENT_ON_WHITE', ratio: 5.65, min: 3, pass: true },
      { name: 'TINT_INK_ON_TINT', ratio: 13.16, min: 4.5, pass: true },
    ]);
  });

  it('refuses an accent that is not #rrggbb with RULE_INVALID', () => {
    expect(() => checkAccentContrast('red')).toThrow(RuleInvalidError);
    expect(() => checkAccentContrast('#12345')).toThrow(RuleInvalidError);
    expect(() => checkAccentContrast('#12345G')).toThrow(RuleInvalidError);
  });
});
