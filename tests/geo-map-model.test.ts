import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import { distanceKm, seawardBearing } from '../shared/geo/coast';
import { DEMO_LIMITATION, LIVE_LIMITATION, NO_GEOMETRY_NOTE, buildBeachMapModel, type LiveEvidence } from '../shared/geo/mapModel';
import { approximateShoreline, type BeachShoreline } from '../shared/geo/shoreline';
import { NO_ZONE_DATA_MESSAGE, displayLevel } from '../shared/geo/zones';
import { mappedFixture } from './fixtures/shoreline';

const beaches = BEACHES.filter((b) => seawardBearing(b.id) !== undefined);
const [A, B] = [beaches[0], beaches[beaches.length - 1]];

const evidence = (over: Partial<LiveEvidence> = {}): LiveEvidence => ({
  level: 'green',
  reasons: ['Wave height is low.'],
  modelTime: '2026-10-26T10:00:00Z',
  authorityEntered: false,
  ...over,
});

const allCoordinates = (zones: ReturnType<typeof buildBeachMapModel>['zones']) =>
  zones.flatMap((z) => (z.geometry.type === 'Polygon' ? z.geometry.coordinates.flat() : z.geometry.coordinates.flat(2)));

describe('demonstration mode', () => {
  const model = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: null }, mappedFixture);

  it('shows four simulated sections A to D with all four colours, and says they are simulated', () => {
    expect(model.mode).toBe('demo');
    expect(model.zones).toHaveLength(4);
    expect(model.zones.every((z) => z.source === 'simulated')).toBe(true);
    expect(model.zones.map((z) => z.section)).toEqual(['A', 'B', 'C', 'D']);
    expect(model.zones.map((z) => displayLevel(z).level).sort()).toEqual(['gray', 'green', 'orange', 'red']);
    expect(model.limitation).toBe(DEMO_LIMITATION);
  });

  it('never builds the live indicator, even when live evidence is supplied', () => {
    const withLive = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: evidence() }, mappedFixture);
    expect(withLive.zones.some((z) => z.source === 'live-model' || z.source === 'authority')).toBe(false);
    expect(withLive.zones).toHaveLength(4);
  });
});

describe('live mode', () => {
  it('shows one beach-wide indicator and NO simulated zone or section', () => {
    const model = buildBeachMapModel({ beachId: A.id, includeSimulated: false, live: evidence() }, mappedFixture);
    expect(model.mode).toBe('live');
    expect(model.zones).toHaveLength(1);
    expect(model.zones[0].source).toBe('live-model');
    expect(model.zones[0].section).toBeUndefined();
    expect(model.zones.some((z) => z.source === 'simulated')).toBe(false);
    expect(model.limitation).toBe(LIVE_LIMITATION);
  });

  it('draws nothing when there is no live evidence, and says there is no zone data', () => {
    const model = buildBeachMapModel({ beachId: A.id, includeSimulated: false, live: null }, mappedFixture);
    expect(model.zones).toEqual([]);
    expect(model.emptyMessage).toBe(NO_ZONE_DATA_MESSAGE);
    expect(model.geometry.available).toBe(true); // the map still zooms to the beach
  });

  it('keeps gray (insufficient evidence) gray, never green', () => {
    const model = buildBeachMapModel({ beachId: A.id, includeSimulated: false, live: evidence({ level: 'gray', reasons: ['Forecast evidence is unavailable.'], modelTime: null }) }, mappedFixture);
    expect(displayLevel(model.zones[0]).level).toBe('gray');
  });

  it('marks a record-driven level as authority information, not a model result', () => {
    const model = buildBeachMapModel({ beachId: A.id, includeSimulated: false, live: evidence({ level: 'red', authorityEntered: true }) }, mappedFixture);
    expect(model.zones[0].source).toBe('authority');
  });
});

describe('switching beaches', () => {
  it('returns each beach its own geometry, with no coordinates from the other beach', () => {
    expect(A.id).not.toBe(B.id);
    const a = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: null });
    const b = buildBeachMapModel({ beachId: B.id, includeSimulated: true, live: null });
    expect(a.zones.length).toBeGreaterThan(0);
    expect(b.zones.length).toBeGreaterThan(0);
    expect(a.zones.every((z) => z.beachId === A.id)).toBe(true);
    expect(b.zones.every((z) => z.beachId === B.id)).toBe(true);
    for (const [lng, lat] of allCoordinates(a.zones)) expect(distanceKm(A.lat, A.lng, lat, lng)).toBeLessThan(1.5);
    for (const [lng, lat] of allCoordinates(b.zones)) expect(distanceKm(B.lat, B.lng, lat, lng)).toBeLessThan(1.5);
    expect(a.geometry.bounds).not.toEqual(b.geometry.bounds);
    const aIds = new Set(a.zones.map((z) => z.id));
    expect(b.zones.some((z) => aIds.has(z.id))).toBe(false);
  });

  it('fits the map around the selected beach only', () => {
    for (const beach of [A, B]) {
      const model = buildBeachMapModel({ beachId: beach.id, includeSimulated: true, live: null });
      const [[south, west], [north, east]] = model.geometry.bounds ?? [[0, 0], [0, 0]];
      expect(south).toBeLessThan(beach.lat + 0.001);
      expect(north).toBeGreaterThan(beach.lat - 0.001);
      expect(west).toBeLessThan(beach.lng + 0.001);
      expect(east).toBeGreaterThan(beach.lng - 0.001);
      expect(north - south).toBeLessThan(0.03);
    }
  });

  it('is repeatable: going A, B, A gives the same A again (nothing stale carries over)', () => {
    const first = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: null });
    buildBeachMapModel({ beachId: B.id, includeSimulated: false, live: evidence() });
    const again = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: null });
    expect(again).toEqual(first);
  });

  it('switching between demo and live for one beach leaves no zones from the other mode', () => {
    const demo = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: evidence() });
    const live = buildBeachMapModel({ beachId: A.id, includeSimulated: false, live: evidence() });
    expect(demo.zones.map((z) => z.id).filter((id) => live.zones.some((z) => z.id === id))).toEqual([]);
  });
});

describe('beaches without geometry', () => {
  it('draws nothing and explains why, for a beach that is not registered', () => {
    for (const includeSimulated of [true, false]) {
      const model = buildBeachMapModel({ beachId: 'atlantis', includeSimulated, live: evidence() });
      expect(model.zones).toEqual([]);
      expect(model.geometry.available).toBe(false);
      expect(model.geometry.bounds).toBeNull();
      expect(model.geometry.note).toBe(NO_GEOMETRY_NOTE);
      expect(model.geometry.shortNote).toMatch(/no zone geometry/i);
    }
  });

  it('draws nothing for a registered beach whose shoreline is missing, instead of borrowing another beach', () => {
    for (const includeSimulated of [true, false]) {
      const model = buildBeachMapModel({ beachId: A.id, includeSimulated, live: evidence() }, () => undefined);
      expect(model.zones).toEqual([]);
      expect(model.geometry.available).toBe(false);
      expect(model.geometry.bounds).toBeNull();
    }
  });

  it('keeps live assessment separate from unavailable overlay geometry', () => {
    const live = buildBeachMapModel({ beachId: A.id, includeSimulated: false, live: evidence() }, approximateShoreline);
    expect(live.zones).toEqual([]);
    expect(live.emptyMessage).toMatch(/assessment received.*geometry is unavailable/i);
    expect(live.geometry.note).toMatch(/No suitable overlay/);
  });

  it('draws nothing when the shoreline data is corrupt', () => {
    const corrupt = (id: string): BeachShoreline => ({ beachId: id, points: [[Number.NaN, 17], [83, Number.NaN]], source: 'osm-coastline', accuracy: 'derived-from-osm', summary: 'x' });
    for (const includeSimulated of [true, false]) {
      expect(buildBeachMapModel({ beachId: A.id, includeSimulated, live: evidence() }, corrupt).zones).toEqual([]);
    }
  });
});

describe('outline accuracy is always disclosed', () => {
  it('says illustrative outlines are illustrative and not surveyed', () => {
    const model = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: null }, approximateShoreline);
    expect(approximateShoreline(A.id)?.accuracy).toBe('illustrative');
    expect(model.geometry.accuracy).toBe('illustrative');
    expect(model.geometry.note).toMatch(/illustrative/i);
    expect(model.geometry.note).toMatch(/not surveyed/i);
    expect(model.geometry.shortNote).toMatch(/illustrative/i);
    expect(model.geometry.shortNote).toMatch(/not surveyed/i);
    expect(model.geometry.attribution).toBeNull();
  });

  it('says mapped-coastline outlines are still not surveyed, and carries the attribution', () => {
    const osm = (id: string): BeachShoreline => ({
      beachId: id,
      points: approximateShoreline(id)?.points ?? [],
      source: 'osm-coastline',
      accuracy: 'derived-from-osm',
      summary: 'mapped',
      attribution: '© OpenStreetMap contributors',
    });
    const model = buildBeachMapModel({ beachId: A.id, includeSimulated: true, live: null }, osm);
    expect(model.geometry.source).toBe('osm-coastline');
    expect(model.geometry.note).toMatch(/OpenStreetMap/);
    expect(model.geometry.note).toMatch(/not surveyed/i);
    expect(model.geometry.attribution).toContain('OpenStreetMap');
  });
});
