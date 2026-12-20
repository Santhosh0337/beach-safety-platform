import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import { getMapAnchor } from '../shared/geo/mapAnchors';
import { distanceKm } from '../shared/geo/coast';
import { MAX_DISPLAY_DISTANCE_KM, getShoreline, ringIsSimple } from '../shared/geo/shoreline';
import { mappedFixture } from './fixtures/shoreline';
import {
  NO_ZONE_DATA_MESSAGE,
  SIMULATED_ZONES,
  VERIFIED_ZONES,
  ZONE_LEVEL_COLOR,
  displayLevel,
  geometryProblem,
  buildLiveIndicatorZone,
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

  it('maps high to red, moderate to orange and unknown to gray', () => {
    expect(displayLevel(zone({ classification: 'high' })).level).toBe('red');
    expect(displayLevel(zone({ classification: 'moderate' })).level).toBe('orange');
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

  it('shows a simulated low zone as green only with a SIMULATED note, never as a verified result', () => {
    const result = displayLevel(zone({ classification: 'low', source: 'simulated', reason: 'Demo', updatedAt: day }));
    expect(result.level).toBe('green');
    expect(result.note).toContain('SIMULATED');
  });

  it('shows a live-model low zone green only with a reason and a model time', () => {
    expect(displayLevel(zone({ classification: 'low', source: 'live-model', reason: 'Complete low sea state', updatedAt: day })).level).toBe('green');
    expect(displayLevel(zone({ classification: 'low', source: 'live-model', reason: 'Complete low sea state' })).level).toBe('gray');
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
    expect(rk).toHaveLength(4);
    for (const z of rushikonda) expect(z.beachId).toBe('rushikonda');
    for (const z of rk) expect(z.beachId).toBe('rk-beach');
    const rkIds = rk.map((z) => z.id);
    expect(rushikonda.filter((z) => rkIds.includes(z.id))).toHaveLength(0);
  });

  it('provides all four colours for every registered beach except the explicitly unresolved Om Beach corridor', () => {
    for (const beach of BEACHES) {
      const levels = getZonesForBeach(beach.id, { includeSimulated: true }).map((z) => displayLevel(z).level);
      // Om Beach's intricate mapped headlands need segment-level geographic review.
      // Permit an explicit absence, not a straight fallback, until that review is complete.
      if (beach.id === 'om-beach' && levels.length === 0) {
        expect(getShoreline(beach.id)?.source).toBe('osm-coastline');
        continue;
      }
      expect([...levels].sort(), beach.id).toEqual(['gray', 'green', 'orange', 'red']);
    }
  });

  it('creates no demonstration zones for an unregistered beach', () => {
    expect(getZonesForBeach('atlantis', { includeSimulated: true })).toHaveLength(0);
  });

  it('varies the order of demonstration colours between beaches', () => {
    const orders = new Set(BEACHES.map((b) => getZonesForBeach(b.id, { includeSimulated: true }).map((z) => z.classification).join(',')));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('builds a live indicator only from a real level, and keeps gray gray', () => {
    const day = '2026-10-30T10:00:00Z';
    const gray = buildLiveIndicatorZone('marina-chennai', { level: 'gray', reasons: ['Marine forecast evidence is unavailable.'], modelTime: null }, mappedFixture);
    expect(gray && displayLevel(gray).level).toBe('gray');
    expect(gray?.source).toBe('live-model');
    const orange = buildLiveIndicatorZone('marina-chennai', { level: 'orange', reasons: ['x'], modelTime: day }, mappedFixture);
    expect(orange && displayLevel(orange).level).toBe('orange');
    expect(buildLiveIndicatorZone('atlantis', { level: 'green', reasons: ['x'], modelTime: day })).toBeNull();
  });

  it('never turns a missing live model time into green', () => {
    const noTime = buildLiveIndicatorZone('marina-chennai', { level: 'green', reasons: ['Lower assessed sea-state risk'], modelTime: null }, mappedFixture);
    expect(noTime && displayLevel(noTime).level).toBe('gray');
  });

  it('labels every simulated zone as simulated and keeps it near its own beach', () => {
    for (const z of SIMULATED_ZONES) {
      expect(z.source).toBe('simulated');
      expect(isValidZone(z)).toBe(true);
      const beach = getMapAnchor(z.beachId);
      if (!beach) throw new Error(`Unknown beach ${z.beachId}`);
      const rings = z.geometry.type === 'Polygon' ? z.geometry.coordinates : z.geometry.coordinates.flat();
      for (const ring of rings) {
        expect(ringIsSimple(ring), z.id).toBe(true);
        for (const [lng,lat] of ring) expect(distanceKm(beach.lat,beach.lng,lat,lng), z.id).toBeLessThanOrEqual(MAX_DISPLAY_DISTANCE_KM);
      }
    }
    expect(new Set(SIMULATED_ZONES.map((z) => z.id)).size).toBe(SIMULATED_ZONES.length);
  });

  it('never displays a non-simulated stored zone as green, and keeps every green demo zone labelled simulated', () => {
    for (const z of VERIFIED_ZONES) expect(displayLevel(z).level).not.toBe('green');
    for (const z of SIMULATED_ZONES) expect(z.source).toBe('simulated');
  });

  it('drops inactive zones and zones with invalid geometry before they reach a map', () => {
    // getZonesForBeach filters the shared pools, so invalid or inactive records cannot appear.
    for (const z of getZonesForBeach('rushikonda', { includeSimulated: true })) {
      expect(z.active).toBe(true);
      expect(geometryProblem(z.geometry)).toBeNull();
    }
  });
});
