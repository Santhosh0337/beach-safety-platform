import { describe, expect, it } from 'vitest';
import { BEACHES, DEFAULT_BEACH_ID } from '../src/data/beaches';
import {
  SIMULATED_ENVIRONMENT,
  SIMULATED_INCIDENTS,
} from '../src/data/demo';
import { SIMULATED_ZONES, displayLevel } from '../shared/geo/zones';

describe('beach configuration', () => {
  it('uses Rushikonda as the default beach and keeps both original stations', () => {
    expect(DEFAULT_BEACH_ID).toBe('rushikonda');
    const ids = BEACHES.map((beach) => beach.id);
    expect(ids).toContain('rushikonda');
    expect(ids).toContain('rk-beach');
  });

  it('keeps the original stations associated with Andhra Pradesh', () => {
    for (const id of ['rushikonda', 'rk-beach']) {
      const beach = BEACHES.find((item) => item.id === id);
      expect(beach?.state).toBe('Andhra Pradesh');
      expect(beach?.stateCode).toBe('AP');
    }
  });
});

describe('simulated demonstration data', () => {
  const everyItem = [
    ...SIMULATED_INCIDENTS,
    ...Object.values(SIMULATED_ENVIRONMENT),
  ];

  it('marks every item as simulated', () => {
    expect(everyItem.length).toBeGreaterThan(0);
    for (const item of everyItem) {
      expect(item.provenance).toBe('simulated');
    }
    for (const zone of SIMULATED_ZONES) {
      expect(zone.source).toBe('simulated');
    }
  });

  it('only refers to configured beaches', () => {
    const beachIds = new Set<string>(BEACHES.map((beach) => beach.id));
    for (const item of [...SIMULATED_ZONES, ...SIMULATED_INCIDENTS]) {
      expect(beachIds.has(item.beachId)).toBe(true);
    }
  });

  it('labels every simulated zone, including the green ones, as simulated demonstration data', () => {
    // Demonstration mode deliberately shows green, orange, red and gray so the map can be demonstrated.
    // A green simulated zone is therefore allowed, but it must always carry the SIMULATED source and note.
    for (const zone of SIMULATED_ZONES) {
      expect(zone.source).toBe('simulated');
      if (zone.classification === 'low') {
        expect(displayLevel(zone).level).toBe('green');
        expect(displayLevel(zone).note).toContain('SIMULATED');
      }
    }
  });

  it('gives every simulated item a unique id', () => {
    const ids = [...SIMULATED_ZONES, ...SIMULATED_INCIDENTS].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
