
import { describe, expect, it } from 'vitest';
import { assessBeachRisk } from '../server/risk/engine';

const base = {
  beachId: 'rushikonda',
  evidenceStatus: 'available' as const,
  waveHeightM: 0.8,
  modelAgeSeconds: 600,
  wavePeriodSeconds: 7,
  waveDirectionDegrees: 120,
  windWaveHeightM: 0.3,
  swellWaveHeightM: 0.6,
  swellWavePeriodSeconds: 8,
  seaSurfaceTemperatureC: 28,
};

describe('assessBeachRisk', () => {
  it('returns a provisional result for valid fresh evidence', () => {
    const result = assessBeachRisk(base);

    expect(result.level).toBe('green');
    expect(result.assessmentStatus).toBe('provisional');
    expect(result.provenance).toBe('live-model');
    expect(result.score).not.toBeNull();
  });

  it('uses higher prototype levels for higher wave heights', () => {
    expect(assessBeachRisk({ ...base, waveHeightM: 1.2 }).level)
      .toBe('orange');
    expect(assessBeachRisk({ ...base, waveHeightM: 1.8 }).level)
      .toBe('orange');
    expect(assessBeachRisk({ ...base, waveHeightM: 2.5 }).level)
      .toBe('red');
  });

  it('handles values immediately below and at each threshold', () => {
    expect(assessBeachRisk({ ...base, waveHeightM: 1.1999 }).level)
      .toBe('yellow');
    expect(assessBeachRisk({ ...base, waveHeightM: 1.2 }).level)
      .toBe('orange');

    expect(assessBeachRisk({ ...base, waveHeightM: 1.7999 }).level)
      .toBe('orange');
    expect(assessBeachRisk({ ...base, waveHeightM: 1.8 }).level)
      .toBe('orange');

    expect(assessBeachRisk({ ...base, waveHeightM: 2.4999 }).level)
      .toBe('orange');
    expect(assessBeachRisk({ ...base, waveHeightM: 2.5 }).level)
      .toBe('red');
  });

  it('does not produce green when evidence is stale', () => {
    const result = assessBeachRisk({
      ...base,
      evidenceStatus: 'stale',
    });

    expect(result.level).toBe('gray');
    expect(result.score).toBeNull();
    expect(result.assessmentStatus).toBe('insufficient-evidence');
  });

  it('does not produce green when evidence is unavailable', () => {
    const result = assessBeachRisk({
      ...base,
      evidenceStatus: 'unavailable',
    });

    expect(result.level).toBe('gray');
    expect(result.score).toBeNull();
  });

  it('rejects missing, invalid and negative wave heights', () => {
    for (const waveHeightM of [
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -1,
    ]) {
      const result = assessBeachRisk({ ...base, waveHeightM });

      expect(result.level).toBe('gray');
      expect(result.assessmentStatus).toBe('insufficient-evidence');
    }
  });

  it('rejects missing, invalid, negative and overly old model ages', () => {
    for (const modelAgeSeconds of [
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -1,
      10_801,
    ]) {
      const result = assessBeachRisk({ ...base, modelAgeSeconds });

      expect(result.level).toBe('gray');
      expect(result.score).toBeNull();
    }
  });

  it('accepts a forecast exactly at the three-hour freshness limit', () => {
    const result = assessBeachRisk({
      ...base,
      modelAgeSeconds: 10_800,
    });

    expect(result.level).toBe('green');
    expect(result.assessmentStatus).toBe('provisional');
  });

  it('treats zero wave height as valid model input, not proof of safety', () => {
    const result = assessBeachRisk({
      ...base,
      waveHeightM: 0,
    });

    expect(result.level).toBe('green');
    expect(result.assessmentStatus).toBe('provisional');
    expect(result.reasons.join(' ')).toContain('other hazards may be present');
    expect(result.disclaimer).toContain('cannot detect rip currents');
  });

  it('gives a confirmed official closure precedence over the score', () => {
    const result = assessBeachRisk({
      ...base,
      officialClosureConfirmed: true,
    });

    expect(result.level).toBe('red');
    expect(result.score).toBeNull();
    expect(result.assessmentStatus).toBe('override');
    expect(result.provenance).toBe('authority-entered');
  });

  it('gives a confirmed critical hazard precedence over the score', () => {
    const result = assessBeachRisk({
      ...base,
      criticalHazardConfirmed: true,
    });

    expect(result.level).toBe('red');
    expect(result.score).toBeNull();
    expect(result.assessmentStatus).toBe('override');
  });

  it('gives a confirmed closure precedence even when forecast data is unavailable', () => {
    const result = assessBeachRisk({
      ...base,
      evidenceStatus: 'unavailable',
      waveHeightM: null,
      modelAgeSeconds: null,
      officialClosureConfirmed: true,
    });

    expect(result.level).toBe('red');
    expect(result.assessmentStatus).toBe('override');
    expect(result.provenance).toBe('authority-entered');
  });

  it('never gives green from wave height alone: an incomplete forecast is gray', () => {
    const onlyHeight = {
      beachId: 'rushikonda',
      evidenceStatus: 'available' as const,
      waveHeightM: 0.3,
      modelAgeSeconds: 600,
    };
    const result = assessBeachRisk(onlyHeight);
    expect(result.level).toBe('gray');
    expect(result.score).toBeNull();
    expect(result.reasons.join(' ')).toContain('incomplete');
  });

  it('names each missing field when a low forecast is incomplete', () => {
    const result = assessBeachRisk({ ...base, wavePeriodSeconds: null, waveDirectionDegrees: null, swellWaveHeightM: null, windWaveHeightM: null });
    expect(result.level).toBe('gray');
    const text = result.reasons.join(' ');
    expect(text).toContain('wave period');
    expect(text).toContain('wave direction');
    expect(text).toContain('swell or wind-wave height');
  });

  it('raises a low sea state one step for energetic long-period swell', () => {
    const result = assessBeachRisk({ ...base, waveHeightM: 0.9, swellWaveHeightM: 1.0, swellWavePeriodSeconds: 12 });
    expect(result.level).toBe('orange');
    expect(result.reasons.join(' ')).toContain('long-period swell');
  });

  it('raises a low sea state one step for wind-wave chop', () => {
    expect(assessBeachRisk({ ...base, waveHeightM: 1.0, windWaveHeightM: 1.2 }).level).toBe('orange');
  });

  it('raises orange to red with a modifier, and never lowers a level', () => {
    expect(assessBeachRisk({ ...base, waveHeightM: 1.5, swellWaveHeightM: 1.4, swellWavePeriodSeconds: 11 }).level).toBe('red');
    expect(assessBeachRisk({ ...base, waveHeightM: 3, swellWaveHeightM: 0.1, swellWavePeriodSeconds: 4, windWaveHeightM: 0.1 }).level).toBe('red');
  });

  it('does not let sea temperature or direction change the level', () => {
    const a = assessBeachRisk({ ...base, seaSurfaceTemperatureC: 12, waveDirectionDegrees: 10 });
    const b = assessBeachRisk({ ...base, seaSurfaceTemperatureC: 33, waveDirectionDegrees: 250 });
    expect(a.level).toBe(b.level);
  });

  it('reports the methodology version', () => {
    expect(assessBeachRisk(base).methodology).toBe('sea-state-indicator-v3');
  });

  it('includes an explanatory reason and safety disclaimer', () => {
    const result = assessBeachRisk(base);

    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.disclaimer).toContain('Not an official');
  });
});
