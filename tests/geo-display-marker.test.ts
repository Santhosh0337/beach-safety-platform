import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import { beachDisplayMarker } from '../shared/geo/displayMarker';
import { getMapAnchor } from '../shared/geo/mapAnchors';
import { buildBeachMapModel } from '../shared/geo/mapModel';
import { approximateShoreline, getShoreline, type BeachShoreline } from '../shared/geo/shoreline';
import { fitPadding } from '../src/features/map/fitPadding';

const beach = BEACHES[0];
const anchor = getMapAnchor(beach.id)!;
const fixture: BeachShoreline = {
  beachId: beach.id, source: 'osm-coastline', accuracy: 'derived-from-osm',
  summary: 'Synthetic test data',
  points: [[anchor.lng + 0.002, anchor.lat - 0.003], [anchor.lng + 0.002, anchor.lat + 0.004]],
};

describe('display marker, independent of forecast coordinates', () => {
  it('projects onto the interior of a segment, rather than the nearest vertex', () => {
    const marker = beachDisplayMarker(beach.id, fixture)!;
    expect(marker.basis).toBe('mapped-coastline');
    expect(marker.lat).toBeCloseTo(anchor.lat, 9);
    expect(marker.lng).toBeCloseTo(anchor.lng + 0.002, 9);
  });
  it('uses the closest endpoint when projection is outside the segment', () => {
    const marker = beachDisplayMarker(beach.id, { ...fixture, points: [
      [anchor.lng + 0.002, anchor.lat + 0.003], [anchor.lng + 0.002, anchor.lat + 0.004],
    ] })!;
    expect(marker.lat).toBeCloseTo(anchor.lat + 0.003, 9);
  });
  it('does not project onto illustrative or foreign geometry', () => {
    for (const line of [approximateShoreline(beach.id), { ...fixture, beachId: 'other' }, undefined]) {
      expect(beachDisplayMarker(beach.id, line)).toEqual({ ...anchor, basis: 'map-reference' });
    }
    expect(beachDisplayMarker('unknown')).toBeNull();
  });
  it('falls back when the map model rejects corrupted geometry', () => {
    const model = buildBeachMapModel({ beachId: beach.id, includeSimulated: true, live: null }, () => ({
      ...fixture, points: [[0, 0], [1, 1]],
    }));
    expect(model.geometry.marker).toEqual({ ...anchor, basis: 'map-reference' });
    expect(model.geometry.bounds).toBeNull();
  });
  it('uses the same marker on demo and live maps, and never mutates beach records', () => {
    for (const b of BEACHES) {
      const before = { ...b };
      const demo = buildBeachMapModel({ beachId: b.id, includeSimulated: true, live: null });
      const live = buildBeachMapModel({ beachId: b.id, includeSimulated: false, live: null });
      expect(demo.geometry.marker).toEqual(live.geometry.marker);
      const marker = live.geometry.marker!;
      expect(Number.isFinite(marker.lat) && Number.isFinite(marker.lng)).toBe(true);
      if (getShoreline(b.id)?.source === 'osm-coastline') {
        expect(marker.basis).toBe('mapped-coastline');
        const [[south, west], [north, east]] = live.geometry.bounds!;
        expect(marker.lat).toBeGreaterThanOrEqual(south);
        expect(marker.lat).toBeLessThanOrEqual(north);
        expect(marker.lng).toBeGreaterThanOrEqual(west);
        expect(marker.lng).toBeLessThanOrEqual(east);
      }
      expect(b).toEqual(before);
    }
  });
});

describe('map framing', () => {
  it('uses ordinary padding if there are no overlays', () => {
    expect(fitPadding(800, 460, { top: 0, right: 0, bottom: 0 })).toEqual({
      paddingTopLeft: [28, 28], paddingBottomRight: [28, 28],
    });
  });
  it('reserves more space for overlays than for clear edges', () => {
    expect(fitPadding(800, 460, { top: 64, right: 52, bottom: 82 })).toEqual({
      paddingTopLeft: [28, 76], paddingBottomRight: [64, 94],
    });
  });
  it('keeps a usable map area on narrow or very short screens', () => {
    const { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom] } =
      fitPadding(240, 160, { top: 100, right: 190, bottom: 100 });
    expect(left + right).toBeLessThanOrEqual(240 * 0.6);
    expect(top + bottom).toBeLessThanOrEqual(160 * 0.6);
  });
});
