import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import { seawardBearing } from '../shared/geo/coast';
import { approximateShoreline, pointInRing, type Position } from '../shared/geo/shoreline';
import { buildSimulatedZones, buildLiveIndicatorZone } from '../shared/geo/zones';
import {
  DEFAULT_SATELLITE_URL,
  FIT_MAX_ZOOM,
  MAP_MAX_ZOOM,
  STREET_URL,
  TILE_ERRORS_BEFORE_FALLBACK,
  attributionFor,
  fallbackAfterFailure,
  getBasemaps,
  isValidTileTemplate,
} from '../src/features/map/basemaps';
import { mappedFixture } from './fixtures/shoreline';
import { ZONE_STATUS_SHORT, zoneLabelParts, zoneLabelPoint } from '../src/features/map/zoneLabels';

describe('basemaps', () => {
  const maps = getBasemaps();

  it('defaults to satellite imagery with the Esri credit, and needs no API key', () => {
    expect(maps.satellite.url).toBe(DEFAULT_SATELLITE_URL);
    for (const token of ['{z}', '{y}', '{x}']) expect(maps.satellite.url).toContain(token);
    expect(maps.satellite.attribution.map((p) => p.text).join(' ')).toContain('Esri');
    for (const url of [maps.satellite.url, maps.street.url]) expect(url).not.toMatch(/key=|token=|apikey/i);
    expect(maps.street.url).toBe(STREET_URL);
    expect(maps.street.attribution.map((p) => p.text).join(' ')).toContain('OpenStreetMap');
  });

  it('never fits closer than the last real satellite zoom, so empty tiles are not requested for the fit', () => {
    expect(FIT_MAX_ZOOM).toBeLessThanOrEqual(maps.satellite.maxNativeZoom);
    expect(MAP_MAX_ZOOM).toBeGreaterThanOrEqual(FIT_MAX_ZOOM);
  });

  it('accepts a custom https tile template and uses its own attribution', () => {
    const custom = getBasemaps({ VITE_SATELLITE_TILE_URL: 'https://tiles.example.org/{z}/{x}/{y}.jpg', VITE_SATELLITE_ATTRIBUTION: 'Imagery © Example' });
    expect(custom.satellite.url).toBe('https://tiles.example.org/{z}/{x}/{y}.jpg');
    expect(custom.satellite.attribution[0].text).toBe('Imagery © Example');
  });

  it('ignores an unsafe or malformed custom template and keeps the default', () => {
    for (const bad of ['http://tiles.example.org/{z}/{x}/{y}.jpg', 'https://tiles.example.org/{z}/{x}.jpg', 'javascript:alert(1)', '', undefined]) {
      expect(isValidTileTemplate(bad)).toBe(false);
      expect(getBasemaps({ VITE_SATELLITE_TILE_URL: bad }).satellite.url).toBe(DEFAULT_SATELLITE_URL);
    }
  });

  it('falls back from satellite to the street map and says so; the street map has no further fallback', () => {
    const sat = fallbackAfterFailure('satellite');
    expect(sat.next).toBe('street');
    expect(sat.notice).toMatch(/street map/i);
    expect(fallbackAfterFailure('street').next).toBeNull();
  });

  it('does not switch basemap on a single failed tile', () => {
    expect(TILE_ERRORS_BEFORE_FALLBACK).toBeGreaterThanOrEqual(2);
  });

  it('credits OpenStreetMap for the coastline only when the outlines came from it', () => {
    expect(attributionFor(maps.satellite, 'approximate-bearing').map((p) => p.text).join(' ')).not.toContain('Coastline');
    expect(attributionFor(maps.satellite, null).length).toBe(maps.satellite.attribution.length);
    expect(attributionFor(maps.satellite, 'osm-coastline').map((p) => p.text).join(' ')).toContain('Coastline © OpenStreetMap');
  });
});

describe('on-map zone labels', () => {
  const id = BEACHES.filter((b) => seawardBearing(b.id) !== undefined)[0].id;
  const zones = buildSimulatedZones(id, approximateShoreline);

  it('shows the section letter, plain-words status and a SIM tag on simulated zones', () => {
    for (const zone of zones) {
      const parts = zoneLabelParts(zone);
      expect(parts.id).toBe(zone.section);
      expect(parts.simulated).toBe(true);
      expect(Object.values(ZONE_STATUS_SHORT)).toContain(parts.status);
      expect(parts.ariaLabel).toMatch(/Simulated/);
    }
  });

  it('labels the live indicator as beach-wide, with no section letter and no SIM tag', () => {
    const live = buildLiveIndicatorZone(id, { level: 'orange', reasons: ['x'], modelTime: null }, mappedFixture);
    if (!live) throw new Error('missing mapped fixture indicator');
    const parts = zoneLabelParts(live);
    expect(parts.id).toBeNull();
    expect(parts.simulated).toBe(false);
    expect(parts.status).toMatch(/^Beach-wide/);
  });

  it('puts each label inside its own zone', () => {
    const line = approximateShoreline(id);
    expect(line).toBeDefined();
    for (const zone of zones) {
      const point = zoneLabelPoint(zone);
      if (!point || zone.geometry.type !== 'Polygon') throw new Error('missing label point');
      expect(pointInRing([point[1], point[0]] as Position, zone.geometry.coordinates[0] as Position[])).toBe(true);
    }
  });
});
