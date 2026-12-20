import { describe, expect, it } from 'vitest';
import { bearingDeg, destinationPoint, distanceKm } from '../shared/geo/coast';
import {
  OSM_ATTRIBUTION,
  joinWays,
  diagnoseShorelineCandidates,
  overpassQuery,
  pickShorelineFromOverpass,
  readGeneratedShorelines,
  renderGeneratedShorelines,
  toBeachShoreline,
  type OverpassWay,
} from '../shared/geo/osmShoreline';
import { polylineLengthKm, ringIsSimple, shorelineSections } from '../shared/geo/shoreline';

const REF = { lat: 17.7142, lng: 83.3236 };
const HEADING = 45; // coast runs north-east; with land on the left, the sea is on the right (south-east)

/** Nodes every 100 m along the heading, centred on a point `offsetKm` seaward of the reference. */
function coast(id: number, halfKm: number, offsetKm = 0, startKm = -halfKm, endKm = halfKm, tags: Record<string, string> = { natural: 'coastline' }): OverpassWay {
  const centre = destinationPoint(REF.lat, REF.lng, (HEADING + 90) % 360, offsetKm);
  const geometry = [];
  for (let km = startKm; km <= endKm + 1e-9; km += 0.1) {
    const p = destinationPoint(centre.latitude, centre.longitude, km >= 0 ? HEADING : (HEADING + 180) % 360, Math.abs(km));
    geometry.push({ lat: p.latitude, lon: p.longitude });
  }
  return { type: 'way', id, tags, geometry };
}

describe('picking a shoreline from OpenStreetMap coastline ways', () => {
  it('cuts a 1.2 km window around the nearest coastline and keeps its direction (sea on the right)', () => {
    const picked = pickShorelineFromOverpass([coast(1, 1.5)], REF.lat, REF.lng);
    if (!picked) throw new Error('expected a shoreline');
    expect(Math.abs(polylineLengthKm(picked.points) - 1.2)).toBeLessThan(0.02);
    expect(picked.nearestKm).toBeLessThan(0.06);
    const first = picked.points[0];
    const last = picked.points[picked.points.length - 1];
    expect(Math.abs(bearingDeg(first[1], first[0], last[1], last[0]) - HEADING)).toBeLessThan(1);
    expect(picked.wayIds).toEqual([1]);
  });

  it('returns nothing when no coastline is mapped close enough', () => {
    expect(pickShorelineFromOverpass([coast(1, 1.5, 2.5)], REF.lat, REF.lng)).toBeNull();
    expect(pickShorelineFromOverpass([], REF.lat, REF.lng)).toBeNull();
  });

  it('ignores ways that are not natural=coastline', () => {
    expect(pickShorelineFromOverpass([coast(1, 1.5, 0, -1.5, 1.5, { natural: 'beach' })], REF.lat, REF.lng)).toBeNull();
  });

  it('ignores malformed elements without throwing', () => {
    const bad: OverpassWay[] = [
      { type: 'way', id: 7, tags: { natural: 'coastline' } },
      { type: 'way', id: 8, tags: { natural: 'coastline' }, geometry: [{ lat: Number.NaN, lon: 83 }, { lat: 17, lon: 83.1 }] },
      { type: 'node', id: 9 },
    ];
    expect(pickShorelineFromOverpass([...bad, coast(1, 1.5)], REF.lat, REF.lng)?.wayIds).toEqual([1]);
  });

  it('joins a coastline that is split across two ways, in any input order', () => {
    const a = coast(10, 1.5, 0, -1.5, 0);
    const b = coast(11, 1.5, 0, 0, 1.5);
    for (const ways of [[a, b], [b, a]]) {
      const chains = joinWays(ways);
      expect(chains).toHaveLength(1);
      expect(chains[0].wayIds).toEqual([10, 11]);
      const picked = pickShorelineFromOverpass(ways, REF.lat, REF.lng);
      expect(Math.abs(polylineLengthKm(picked?.points ?? []) - 1.2)).toBeLessThan(0.02);
    }
  });

  it('chooses the nearer of two parallel coastlines', () => {
    const near = coast(1, 1.5, 0.2);
    const far = coast(2, 1.5, 1.0);
    expect(pickShorelineFromOverpass([far, near], REF.lat, REF.lng)?.wayIds).toEqual([1]);
  });

  it('finds a nearby segment even when both vertices are far away', () => {
    const way = coast(30, 2);
    way.geometry = [way.geometry![0], way.geometry!.at(-1)!];
    const picked = pickShorelineFromOverpass([way], REF.lat, REF.lng, { maxDistanceKm: 0.1 });
    expect(picked?.nearestKm).toBeLessThan(0.01);
    expect(polylineLengthKm(picked?.points ?? [])).toBeCloseTo(1.2, 2);
  });

  it('evaluates a longer nearby candidate after rejecting the nearest stub', () => {
    const result = diagnoseShorelineCandidates([coast(1, 0.1), coast(2, 1.5, 0.2)], REF.lat, REF.lng);
    expect(result.picked?.wayIds).toEqual([2]);
    expect(result.candidates.map((c) => c.reason)).toEqual(['too-short', 'accepted']);
  });

  it('rejects a stub that is too short to be a beach shoreline', () => {
    expect(pickShorelineFromOverpass([coast(1, 0.2)], REF.lat, REF.lng)).toBeNull();
  });
});

describe('turning a picked shoreline into usable zone geometry', () => {
  const picked = pickShorelineFromOverpass([coast(1, 1.5)], REF.lat, REF.lng);
  if (!picked) throw new Error('fixture failed');
  const shoreline = toBeachShoreline('test-beach', picked, '2026-10-26T00:00:00.000Z');

  it('labels the data as OpenStreetMap derived, with attribution', () => {
    expect(shoreline.source).toBe('osm-coastline');
    expect(shoreline.accuracy).toBe('derived-from-osm');
    expect(shoreline.attribution).toBe(OSM_ATTRIBUTION);
    expect(shoreline.summary).toMatch(/not a survey/i);
  });

  it('rounds coordinates to 6 decimal places (about 0.1 m)', () => {
    for (const [lng, lat] of shoreline.points) {
      expect(Math.abs(lng * 1e6 - Math.round(lng * 1e6))).toBeLessThan(1e-3);
      expect(Math.abs(lat * 1e6 - Math.round(lat * 1e6))).toBeLessThan(1e-3);
    }
  });

  it('yields four simple, contiguous sections', () => {
    const sections = shorelineSections(shoreline.points);
    expect(sections.map((s) => s.letter)).toEqual(['A', 'B', 'C', 'D']);
    for (const s of sections) expect(ringIsSimple(s.ring)).toBe(true);
    // The sea side of the band is on the right of travel (south-east of a north-east coast).
    const seaVertex = sections[0].ring[0];
    const start = shoreline.points[0];
    expect(Math.abs(bearingDeg(start[1], start[0], seaVertex[1], seaVertex[0]) - ((HEADING + 90) % 360))).toBeLessThan(2);
    expect(distanceKm(start[1], start[0], seaVertex[1], seaVertex[0])).toBeGreaterThan(0.08);
  });
});

describe('generated shoreline file and query', () => {
  const picked = pickShorelineFromOverpass([coast(1, 1.5)], REF.lat, REF.lng);
  if (!picked) throw new Error('fixture failed');
  const entries = { 'test-beach': toBeachShoreline('test-beach', picked, '2026-10-26T00:00:00.000Z') };

  it('round-trips through the generated source text', () => {
    const text = renderGeneratedShorelines(entries, ['other-beach'], '2026-10-26T00:00:00.000Z');
    expect(readGeneratedShorelines(text)).toEqual(entries);
    expect(text).toContain('OpenStreetMap');
    expect(text).toContain('other-beach');
  });

  it('refuses to read a file without the generated markers', () => {
    expect(() => readGeneratedShorelines('export const X = {};')).toThrow();
  });

  it('asks Overpass only for coastline ways near the beach', () => {
    const q = overpassQuery(REF.lat, REF.lng);
    expect(q).toContain('"natural"="coastline"');
    expect(q).toContain('around:1500');
    expect(q).toContain('out geom');
  });
});
