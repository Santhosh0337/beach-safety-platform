import { describe, expect, it } from 'vitest';
import { getBeach } from "../shared/geo/beaches";
import { getMapAnchor } from "../shared/geo/mapAnchors";
import { OFFLINE_SOURCE, mergeOfflineProposal, parseOfflineExtract, proposeOfflineShoreline } from '../scripts/offline-coastline';
import { GENERATED_SHORELINES } from '../shared/geo/shorelines.generated';

const input = () => ({ source: OFFLINE_SOURCE, crs: 'EPSG:4326', direction: 'land-left', sha256: 'a'.repeat(64),
  elements: [{ type: 'way', id: 1, tags: { natural: 'coastline' }, geometry: [{ lon: 80.51010, lat: 15.83211 }, { lon: 80.51010, lat: 15.84411 }] }] });
const now = '2026-12-07T00:00:00Z';

describe('offline coastline import (synthetic fixtures, not surveyed geometry)', () => {
  it('retains input direction and provenance for a valid local candidate', () => {
    const result = proposeOfflineShoreline('suryalanka', parseOfflineExtract(input()), now);
    expect(result.record).not.toBeNull();
    expect(result.record!.points[0][1]).toBeLessThan(result.record!.points.at(-1)![1]);
    expect(result.record!.summary).toContain('a'.repeat(64));
    expect(result.record!.source).toBe('osm-coastline');
  });
  it('rejects untrusted formats and out-of-range coordinates', () => {
    expect(() => parseOfflineExtract({ ...input(), crs: 'EPSG:3857' })).toThrow();
    const bad = input(); bad.elements[0].geometry[0].lat = 100;
    expect(() => parseOfflineExtract(bad)).toThrow();
  });
  it('rejects distant data and preserves the registry', () => {
    const result = proposeOfflineShoreline('om-beach', parseOfflineExtract(input()), now);
    expect(result.record).toBeNull();
    expect(mergeOfflineProposal(GENERATED_SHORELINES, result.record, true)).toBe(GENERATED_SHORELINES);
  });
  it('adds only the selected record and protects existing records without explicit replacement', () => {
    const record = proposeOfflineShoreline('suryalanka', parseOfflineExtract(input()), now).record!;
    const entries = { ...GENERATED_SHORELINES, suryalanka: record };
    expect(mergeOfflineProposal(entries, { ...record, summary: 'new' }, false)).toBe(entries);
    const next = mergeOfflineProposal(GENERATED_SHORELINES, record, false);
    for (const [id, value] of Object.entries(GENERATED_SHORELINES)) {
      if (id !== record.beachId) expect(next[id]).toBe(value);
    }
    expect(mergeOfflineProposal(entries, { ...record, summary: 'new' }, true).suryalanka.summary).toBe('new');
  });
});

describe('map-only coordinate corrections', () => {
  it('uses the corrected anchor without changing the marine registry', () => {
    expect(getMapAnchor('suryalanka')).toEqual({ lat: 15.83811, lng: 80.51010 });
    expect(getBeach('suryalanka')).toMatchObject({ lat: 15.895, lng: 80.524 });
    expect(getMapAnchor('tarkarli')).toEqual({ lat: 16.01473, lng: 73.48919 });
    expect(getBeach('tarkarli')).toMatchObject({ lat: 16.011, lng: 73.466 });
    expect(getMapAnchor('chandrabhaga')).toEqual({ lat: 19.86534, lng: 86.11220 });
    expect(getBeach('chandrabhaga')).toMatchObject({ lat: 19.835, lng: 86.098 });
    expect(getMapAnchor('unknown')).toBeUndefined();
  });
  it('does not accept a coastline solely because it is near the old reference', () => {
    const old = input();
    old.elements[0].geometry = [{ lon: 80.524, lat: 15.889 }, { lon: 80.524, lat: 15.901 }];
    expect(proposeOfflineShoreline('suryalanka', parseOfflineExtract(old), now).record).toBeNull();
  });
});
