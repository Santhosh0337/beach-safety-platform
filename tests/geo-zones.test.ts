import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import {
  NO_ZONE_DATA_MESSAGE,
  SIMULATED_ZONES,
  VERIFIED_ZONES,
  ZONE_LEVEL_COLOR,
  displayLevel,
  geometryProblem,
  getZonesForBeach,
  isValidZone,
  type BeachZone,
  type ZonePolygon,
} from '../shared/geo/zones';

const SQUARE: ZonePolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [83.38, 17.78],
      [83.39, 17.78],
      [83.39, 17.79],
      [83.38, 17.79],
      [83.38, 17.78],
    ],
  ],
};

function zone(overrides: Partial<BeachZone> = {}): BeachZone {
  return {
    id: 'z1',
    beachId: 'rushikonda',
    name: 'Test zone',
    geometry: SQUARE,
    classification: 'unknown',
    source: 'verified',
    active: true,
    ...overrides,
  };
}

describe('zone geometry validation', () => {
  it('accepts closed polygons and multipolygons', () => {
    expect(geometryProblem(SQUARE)).toBeNull();
    expect(geometryProblem({ type: 'MultiPolygon', coordinates: [SQUARE.coordinates] })).toBeNull();
  });

  it('rejects invalid geometry instead of repairing it', () => {
    const open = { type: 'Polygon', coordinates: [[[83.38, 17.78], [83.39, 17.78], [83.39, 17.79], [83.38, 17.79]]] };
    const tooShort = { type: 'Polygon', coordinates: [[[83.38, 17.78], [83.39, 17.78], [83.38, 17.78]]] };
    const outOfRange = { type: 'Polygon', coordinates: [[[83.38, 95], [83.39, 17.78], [83.39, 17.79], [83.38, 95]]] };
    const nan = { type: 'Polygon', coordinates: [[[Number.NaN, 17.78], [83.39, 17.78], [83.39, 17.79], [Number.NaN, 17.78]]] };
    for (const bad of [open, tooShort, outOfRange, nan, { type: 'Point', coordinates: [1, 2] }, { type: 'Polygon', coordinates: [] }, { type: 'MultiPolygon', coordinates: [] }, null, undefined, 'x']) {
      expect(geometryProblem(bad)).not.toBeNull();
    }
  });

  it('treats a zone with bad geometry or an unknown beach as invalid', () => {
    expect(isValidZone(zone())).toBe(true);
    expect(isValidZone(zone({ beachId: 'atlantis' }))).toBe(false);
    expect(isValidZone(zone({ geometry: { type: 'Polygon', coordinates: [] } }))).toBe(false);
    expect(isValidZone(zone({ id: '' }))).toBe(false);
  });
});

describe('zone display level: unknown is never safer than recorded', () => {
  const day = '2026-10-30T10:00:00Z';

  it('maps high to red, moderate to yellow and unknown to gray', () => {
    expect(displayLevel(zone({ classification: 'high' })).level).toBe('red');
    expect(displayLevel(zone({ classification: 'moderate' })).level).toBe('yellow');
    expect(displayLevel(zone({ classification: 'unknown' })).level).toBe('gray');
  });

  it('shows green only for a verified or authority classification with a reason and a date', () => {
    expect(displayLevel(zone({ classification: 'low', source: 'verified', reason: 'Lifeguard-designated bathing area', updatedAt: day })).level).toBe('green');
    expect(displayLevel(zone({ classification: 'low', source: 'authority', reason: 'Authority advisory: bathing permitted', updatedAt: day })).level).toBe('green');
  });

  it('downgrades a low classification to gray when the basis is missing', () => {
    for (const overrides of [
      { reason: undefined, updatedAt: day },
      { reason: '   ', updatedAt: day },
      { reason: 'Calm waves', updatedAt: undefined },
      { reason: 'Calm waves', updatedAt: 'not a date' },
    ]) {
      const result = displayLevel(zone({ classification: 'low', source: 'verified', ...overrides }));
      expect(result.level).toBe('gray');
      expect(result.note).toBeDefined();
    }
  });

  it('never shows a simulated zone as green, even if marked low', () => {
    const result = displayLevel(zone({ classification: 'low', source: 'simulated', reason: 'Demo', updatedAt: day }));
    expect(result.level).toBe('gray');
  });

  it('uses four distinct colours for the four levels', () => {
    expect(new Set(Object.values(ZONE_LEVEL_COLOR)).size).toBe(4);
  });
});

describe('zones per beach', () => {
  it('returns no zones by default: nothing verified exists and demonstration mode is off', () => {
    for (const beach of BEACHES) {
      expect(getZonesForBeach(beach.id, { includeSimulated: false })).toHaveLength(0);
    }
    expect(VERIFIED_ZONES).toHaveLength(0);
    expect(NO_ZONE_DATA_MESSAGE).toBe('No verified safety-zone data available for this beach.');
  });

  it('returns simulated zones only on request, and only for the selected beach', () => {
    const rushikonda = getZonesForBeach('rushikonda', { includeSimulated: true });
    const rk = getZonesForBeach('rk-beach', { includeSimulated: true });
    expect(rushikonda.length).toBeGreaterThan(0);
    expect(rk.length).toBeGreaterThan(0);
    for (const z of rushikonda) expect(z.beachId).toBe('rushikonda');
    for (const z of rk) expect(z.beachId).toBe('rk-beach');
    const rkIds = rk.map((z) => z.id);
    expect(rushikonda.filter((z) => rkIds.includes(z.id))).toHaveLength(0);
  });

  it('does not invent demonstration zones for any other beach', () => {
    for (const beach of BEACHES) {
      if (beach.id === 'rushikonda' || beach.id === 'rk-beach') continue;
      expect(getZonesForBeach(beach.id, { includeSimulated: true })).toHaveLength(0);
    }
    expect(getZonesForBeach('atlantis', { includeSimulated: true })).toHaveLength(0);
  });

  it('labels every simulated zone as simulated and keeps it near its own beach', () => {
    for (const z of SIMULATED_ZONES) {
      expect(z.source).toBe('simulated');
      expect(isValidZone(z)).toBe(true);
      const beach = BEACHES.find((b) => b.id === z.beachId);
      const [lng, lat] = (z.geometry.type === 'Polygon' ? z.geometry.coordinates[0][0] : z.geometry.coordinates[0][0][0]) as [number, number];
      expect(Math.abs(lat - (beach?.lat ?? 0)) < 0.01 && Math.abs(lng - (beach?.lng ?? 0)) < 0.01).toBe(true);
    }
    expect(new Set(SIMULATED_ZONES.map((z) => z.id)).size).toBe(SIMULATED_ZONES.length);
  });

  it('never displays any zone in the data as green', () => {
    for (const z of [...VERIFIED_ZONES, ...SIMULATED_ZONES]) {
      expect(displayLevel(z).level).not.toBe('green');
    }
  });

  it('drops inactive zones and zones with invalid geometry before they reach a map', () => {
    // getZonesForBeach filters the shared pools, so invalid or inactive records cannot appear.
    for (const z of getZonesForBeach('rushikonda', { includeSimulated: true })) {
      expect(z.active).toBe(true);
      expect(geometryProblem(z.geometry)).toBeNull();
    }
  });
});
