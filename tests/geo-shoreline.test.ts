import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import { getMapAnchor } from '../shared/geo/mapAnchors';
import { bearingDeg, destinationPoint, distanceKm, seawardBearing } from '../shared/geo/coast';
import {
  APPROX_HALF_LENGTH_KM,
  APPROX_STEP_KM,
  BAND,
  SECTION_COUNT,
  approximateShoreline,
  getShoreline,
  resolveShoreline,
  pointAtDistance,
  pointInRing,
  polylineLengthKm,
  ringCentre,
  ringIsSimple,
  shorelineSections,
  wholeBand,
  type Position,
} from '../shared/geo/shoreline';
import { buildLiveIndicatorZone, buildSimulatedZones, displayLevel, isValidZone } from '../shared/geo/zones';
import { mappedFixture } from './fixtures/shoreline';

const withBearing = BEACHES.filter((b) => seawardBearing(b.id) !== undefined);

/** A curved shoreline: an arc of the given radius, sea on the right of travel. */
function arc(lat: number, lng: number, radiusKm: number, fromDeg: number, toDeg: number, steps = 24): Position[] {
  const pts: Position[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = fromDeg + ((toDeg - fromDeg) * i) / steps;
    const p = destinationPoint(lat, lng, a, radiusKm);
    pts.push([p.longitude, p.latitude]);
  }
  return pts;
}

describe('approximate shoreline', () => {
  it('exists for every registered beach that has an estimated bearing', () => {
    expect(withBearing.length).toBeGreaterThan(0);
    for (const beach of withBearing) expect(approximateShoreline(beach.id)).toBeDefined();
  });

  it('is a straight line through the beach reference point, labelled illustrative', () => {
    for (const beach of withBearing) {
      const line = approximateShoreline(beach.id);
      if (!line) throw new Error('missing');
      expect(line.points).toHaveLength(Math.round((2 * APPROX_HALF_LENGTH_KM) / APPROX_STEP_KM) + 1);
      expect(Math.abs(polylineLengthKm(line.points) - 2 * APPROX_HALF_LENGTH_KM)).toBeLessThan(0.01);
      expect(line.source).toBe('approximate-bearing');
      expect(line.accuracy).toBe('illustrative');
      expect(line.summary).toMatch(/not a surveyed/i);
      const mid = pointAtDistance(line.points, APPROX_HALF_LENGTH_KM);
      expect(distanceKm(getMapAnchor(beach.id)!.lat, getMapAnchor(beach.id)!.lng, mid[1], mid[0])).toBeLessThan(0.01);
    }
  });

  it('keeps the sea on the right-hand side of travel', () => {
    for (const beach of withBearing) {
      const line = approximateShoreline(beach.id);
      const sea = seawardBearing(beach.id);
      if (!line || sea === undefined) throw new Error('missing');
      const first = line.points[0];
      const last = line.points[line.points.length - 1];
      const heading = bearingDeg(first[1], first[0], last[1], last[0]);
      const diff = Math.abs(((heading + 90 - sea + 540) % 360) - 180);
      expect(diff).toBeLessThan(1.5);
    }
  });

  it('gives nothing for an unknown beach instead of inventing geometry', () => {
    expect(approximateShoreline('atlantis')).toBeUndefined();
    expect(getShoreline('atlantis')).toBeUndefined();
  });

  it('is the shoreline used by default while no mapped coastline data has been generated', () => {
    const id = withBearing[0].id;
    expect(resolveShoreline(id, {})?.source).toBe('approximate-bearing');
    const mapped = mappedFixture(id)!;
    expect(resolveShoreline(id, { [id]: mapped })).toEqual(mapped);
    expect(resolveShoreline(id, { [id]: { ...mapped, beachId: 'wrong' } })).toBeUndefined();
  });
});

describe('shoreline sections', () => {
  const beach = withBearing[0];
  const line = approximateShoreline(beach.id);
  if (!line) throw new Error('missing');
  const sections = shorelineSections(line.points);

  it('cuts four contiguous sections lettered A to D in shore order', () => {
    expect(SECTION_COUNT).toBe(4);
    expect(sections.map((s) => s.letter)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('makes sections of equal length that are valid, simple rings', () => {
    for (const s of sections) {
      expect(Math.abs(s.lengthKm - (2 * APPROX_HALF_LENGTH_KM) / 4)).toBeLessThan(0.002);
      expect(ringIsSimple(s.ring)).toBe(true);
      expect(s.ring[0]).toEqual(s.ring[s.ring.length - 1]);
    }
  });

  it('shares an exact boundary edge between neighbours, so there are no gaps or overlaps', () => {
    const key = (p: Position) => `${p[0].toFixed(9)},${p[1].toFixed(9)}`;
    for (let i = 0; i < sections.length - 1; i += 1) {
      const a = new Set(sections[i].ring.map(key));
      const shared = sections[i + 1].ring.map(key).filter((k) => a.has(k));
      expect(new Set(shared).size).toBe(2);
    }
  });

  it('is elongated along the shore: much longer than it is wide', () => {
    for (const s of sections) {
      const width = (BAND.landwardM + BAND.seawardM) / 1000;
      expect(s.lengthKm / width).toBeGreaterThan(1.5);
    }
  });

  it('straddles the shoreline: the shoreline runs through the middle of every section', () => {
    sections.forEach((s, i) => {
      const mid = pointAtDistance(line.points, (polylineLengthKm(line.points) * (i + 0.5)) / 4);
      expect(pointInRing(mid, s.ring)).toBe(true);
    });
  });

  it('extends the wide side of every beach\'s sections towards its seaward bearing, not inland', () => {
    for (const b of withBearing) {
      const shore = approximateShoreline(b.id);
      const sea = seawardBearing(b.id);
      if (!shore || sea === undefined) throw new Error('missing');
      const first = shore.points[0];
      const seaVertex = shorelineSections(shore.points)[0].ring[0];
      const bearing = bearingDeg(first[1], first[0], seaVertex[1], seaVertex[0]);
      expect(Math.abs(((bearing - sea + 540) % 360) - 180)).toBeLessThan(2);
    }
  });

  it('puts more of the band on the sea side than the land side', () => {
    expect(BAND.seawardM).toBeGreaterThan(BAND.landwardM);
    const first = line.points[0];
    const seaVertex = sections[0].ring[0];
    expect(Math.abs(distanceKm(first[1], first[0], seaVertex[1], seaVertex[0]) * 1000 - BAND.seawardM)).toBeLessThan(2);
  });
});

describe('curved and degenerate shorelines', () => {
  it('follows a curved shoreline with sections that stay on the curve', () => {
    const curve = arc(17.7, 83.3, 1.2, 0, 50); // roughly 1 km of gently curving coast
    const parts = shorelineSections(curve);
    expect(parts).toHaveLength(4);
    parts.forEach((s, i) => {
      expect(ringIsSimple(s.ring)).toBe(true);
      const mid = pointAtDistance(curve, (polylineLengthKm(curve) * (i + 0.5)) / 4);
      expect(pointInRing(mid, s.ring)).toBe(true);
    });
  });

  it('drops a section that would cross itself instead of repairing it', () => {
    // A hairpin tighter than the band width.
    const a = destinationPoint(17.7, 83.3, 0, 0);
    const hairpin: Position[] = [
      [a.longitude, a.latitude],
      ...[0.1, 0.2, 0.3].map((km) => {
        const p = destinationPoint(17.7, 83.3, 90, km);
        return [p.longitude, p.latitude] as Position;
      }),
      ...[0.3, 0.2, 0.1].map((km) => {
        const p = destinationPoint(17.70005, 83.3, 90, km);
        return [p.longitude, p.latitude] as Position;
      }),
    ];
    for (const s of shorelineSections(hairpin)) expect(ringIsSimple(s.ring)).toBe(true);
    expect(wholeBand(hairpin) === null || ringIsSimple(wholeBand(hairpin) as Position[])).toBe(true);
  });

  it('returns nothing for a line with no length or too few points', () => {
    expect(shorelineSections([[83.3, 17.7]])).toEqual([]);
    expect(shorelineSections([[83.3, 17.7], [83.3, 17.7]])).toEqual([]);
    expect(shorelineSections([[83.3, 17.7], [83.31, 17.7]], 99)).toEqual([]);
  });

  it('detects a self-crossing ring', () => {
    const bowtie: Position[] = [[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]];
    expect(ringIsSimple(bowtie)).toBe(false);
    expect(ringIsSimple([[0,0],[1,0],[2,0],[0,0]])).toBe(false);
    expect(ringIsSimple([[0,0],[2,0],[1,1],[1,0],[0,0]])).toBe(false);
    expect(ringIsSimple([[0,0],[1,0],[1,1],[0,1]])).toBe(false);
    expect(ringIsSimple([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]])).toBe(true);
  });
});

describe('simulated demonstration zones', () => {
  it('gives every beach four sections A to D with green, orange, red and gray all present', () => {
    for (const beach of withBearing) {
      const zones = buildSimulatedZones(beach.id, approximateShoreline);
      expect(zones, beach.id).toHaveLength(4);
      expect(zones.map((z) => z.section)).toEqual(['A', 'B', 'C', 'D']);
      expect(zones.map((z) => displayLevel(z).level).sort()).toEqual(['gray', 'green', 'orange', 'red']);
      for (const z of zones) {
        expect(z.source).toBe('simulated');
        expect(isValidZone(z)).toBe(true);
        expect(z.name).toContain(`Zone ${z.section}`);
        expect(z.geometryBasis?.accuracy).toBe('illustrative');
      }
    }
  });

  it('arranges the sections one after another along the shore', () => {
    const zones = buildSimulatedZones(withBearing[0].id, approximateShoreline);
    const centres = zones.map((z) => (z.geometry.type === 'Polygon' ? ringCentre(z.geometry.coordinates[0] as Position[]) : [0, 0]));
    for (let i = 1; i < centres.length; i += 1) {
      const gap = distanceKm(centres[i - 1][1], centres[i - 1][0], centres[i][1], centres[i][0]);
      expect(Math.abs(gap - (2 * APPROX_HALF_LENGTH_KM) / 4)).toBeLessThan(0.01);
    }
  });

  it('only attaches sample readings to zones that have them, and never for the unassessed zone', () => {
    const zones = buildSimulatedZones(withBearing[0].id, approximateShoreline);
    for (const z of zones) {
      if (displayLevel(z).level === 'gray') expect(z.sampleReadings).toBeUndefined();
      else expect(z.sampleReadings).toBeDefined();
    }
  });

  it('builds nothing for a beach with no shoreline', () => {
    expect(buildSimulatedZones('atlantis')).toEqual([]);
    expect(buildSimulatedZones(withBearing[0].id, () => undefined)).toEqual([]);
  });
});

describe('live beach-wide indicator zone', () => {
  const id = withBearing[0].id;
  const input = { level: 'green' as const, reasons: ['Wave height is low.'], modelTime: '2026-10-26T10:00:00Z' };

  it('is one band along the whole shoreline, not divided into sections', () => {
    const zone = buildLiveIndicatorZone(id, input, mappedFixture);
    if (!zone) throw new Error('missing');
    expect(zone.section).toBeUndefined();
    expect(zone.source).toBe('live-model');
    expect(isValidZone(zone)).toBe(true);
    const line = approximateShoreline(id);
    if (!line || zone.geometry.type !== 'Polygon') throw new Error('missing');
    for (const km of [0.1, APPROX_HALF_LENGTH_KM, 2 * APPROX_HALF_LENGTH_KM - 0.1]) expect(pointInRing(pointAtDistance(line.points, km), zone.geometry.coordinates[0] as Position[])).toBe(true);
  });

  it('has no geometry for a beach without a shoreline', () => {
    expect(buildLiveIndicatorZone('atlantis', input)).toBeNull();
    expect(buildLiveIndicatorZone(id, input, () => undefined)).toBeNull();
    expect(buildLiveIndicatorZone(id, input, approximateShoreline)).toBeNull();
  });
});
