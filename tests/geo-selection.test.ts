import { describe, expect, it } from 'vitest';
import { getBeach, getBeachesForState } from '../shared/geo/beaches';
import { DEFAULT_SELECTION, normalizeSelection, selectBeach, selectState } from '../shared/geo/selection';

describe('region and beach selection', () => {
  it('defaults to Andhra Pradesh and Rushikonda, preserving the original behaviour', () => {
    expect(DEFAULT_SELECTION).toEqual({ stateCode: 'AP', beachId: 'rushikonda' });
  });

  it('selecting a state picks one of that state\'s beaches, never another state\'s', () => {
    for (const code of ['TN', 'KL', 'GA', 'MH', 'KA', 'OD', 'WB', 'GJ', 'AN', 'PY', 'LD', 'AP']) {
      const selection = selectState(code);
      expect(selection.stateCode).toBe(code);
      expect(selection.beachId).not.toBeNull();
      expect(getBeach(selection.beachId as string)?.stateCode).toBe(code);
      expect(getBeachesForState(code).map((b) => b.id)).toContain(selection.beachId);
    }
  });

  it('selecting a state without beaches leaves no beach selected', () => {
    for (const code of ['DL', 'RJ', 'UP', 'LA', 'DH']) {
      expect(selectState(code)).toEqual({ stateCode: code, beachId: null });
    }
  });

  it('selecting a beach moves the state to match, so they cannot disagree', () => {
    expect(selectBeach('baga')).toEqual({ stateCode: 'GA', beachId: 'baga' });
    expect(selectBeach('marina-chennai')).toEqual({ stateCode: 'TN', beachId: 'marina-chennai' });
  });

  it('switching beaches replaces the whole selection, with nothing carried over', () => {
    const first = selectBeach('rushikonda');
    const second = selectBeach('kovalam-kerala');
    expect(second.beachId).toBe('kovalam-kerala');
    expect(second.stateCode).toBe('KL');
    expect(second).not.toEqual(first);
  });

  it('falls back to the default for unknown states and beaches', () => {
    expect(selectState('ZZ')).toEqual(DEFAULT_SELECTION);
    expect(selectBeach('atlantis')).toEqual(DEFAULT_SELECTION);
  });

  it('repairs stored values that are stale, inconsistent or malicious', () => {
    expect(normalizeSelection(null)).toEqual(DEFAULT_SELECTION);
    expect(normalizeSelection('x')).toEqual(DEFAULT_SELECTION);
    expect(normalizeSelection({ stateCode: 'ZZ', beachId: 'atlantis' })).toEqual(DEFAULT_SELECTION);
    expect(normalizeSelection({ stateCode: 'KL', beachId: 'baga' })).toEqual({ stateCode: 'GA', beachId: 'baga' });
    expect(normalizeSelection({ stateCode: 'TN', beachId: '__proto__' })).toEqual(selectState('TN'));
    expect(normalizeSelection({ stateCode: 'DL' })).toEqual({ stateCode: 'DL', beachId: null });
    expect(normalizeSelection({ beachId: { $ne: '' } })).toEqual(DEFAULT_SELECTION);
  });
});
