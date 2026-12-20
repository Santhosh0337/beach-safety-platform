import { describe, expect, it } from 'vitest';
import { BEACHES } from '../shared/geo/beaches';
import { GENERATED_SHORELINES } from '../shared/geo/shorelines.generated';
import { buildBeachMapModel, type LiveEvidence } from '../shared/geo/mapModel';
import { getShoreline, pointInRing, ringIsSimple } from '../shared/geo/shoreline';
import { displayLevel } from '../shared/geo/zones';
import { zoneLabelPoint } from '../src/features/map/zoneLabels';
import { liveEvidenceForBeach, mapPresentation, type MapRiskResource } from '../src/features/map/mapPresentation';
import { clipOverlay, occupiedOverlaySpace } from '../src/features/map/overlayLayout';
import { fitPadding } from '../src/features/map/fitPadding';
import type { RiskAssessmentDto } from '../src/tourist/types';

const evidence: LiveEvidence = { level: 'green', reasons: ['Fixture only'], modelTime: '2026-12-20T00:00:00Z', authorityEntered: false };

describe('Phase 10: complete registered-beach coverage', () => {
  it('has a mapped coastline for every registered beach and no orphan records', () => {
    expect(Object.keys(GENERATED_SHORELINES).sort()).toEqual(BEACHES.map(beach => beach.id).sort());
    expect(BEACHES.length).toBeGreaterThanOrEqual(40);
  });

  it.each(BEACHES.map(b => [b.id] as const))('validates live/demo isolation and geometry for %s', (beachId) => {
    expect(getShoreline(beachId)?.source).toBe('osm-coastline');
    const demo = buildBeachMapModel({ beachId, includeSimulated: true, live: evidence });
    expect(demo.zones.filter(z => z.source === 'simulated').map(z => z.section)).toEqual(['A', 'B', 'C', 'D']);
    expect(demo.zones.some(z => z.source === 'live-model')).toBe(false);
    expect(demo.zones.filter(z => z.source === 'simulated').map(z => displayLevel(z).level).sort()).toEqual(['gray', 'green', 'orange', 'red']);
    const live = buildBeachMapModel({ beachId, includeSimulated: false, live: evidence });
    expect(live.zones.filter(z => z.source === 'live-model')).toHaveLength(1);
    expect(live.zones.some(z => z.source === 'simulated')).toBe(false);
    const indicator = live.zones.find(z => z.source === 'live-model')!;
    expect(indicator.section).toBeUndefined();
    expect(displayLevel(indicator).level).toBe('green');
    expect(demo.geometry.marker).toEqual(live.geometry.marker);
    for (const model of [demo, live]) {
      expect(model.geometry.accuracy).toBe('derived-from-osm');
      expect(model.geometry.marker?.basis).toBe('mapped-coastline');
      const [[south, west], [north, east]] = model.geometry.bounds!;
      for (const zone of model.zones) {
        expect(zone.beachId).toBe(beachId);
        expect(zone.geometry.type).toBe('Polygon');
        if (zone.geometry.type !== 'Polygon') throw new Error('Expected a coastal polygon');
        const ring = zone.geometry.coordinates[0];
        expect(ringIsSimple(ring)).toBe(true);
        const point = zoneLabelPoint(zone);
        expect(point).not.toBeNull();
        expect(pointInRing([point![1], point![0]], ring)).toBe(true);
        for (const [lng, lat] of ring) {
          expect(lat).toBeGreaterThanOrEqual(south);
          expect(lat).toBeLessThanOrEqual(north);
          expect(lng).toBeGreaterThanOrEqual(west);
          expect(lng).toBeLessThanOrEqual(east);
        }
      }
    }
    const unknown = buildBeachMapModel({ beachId, includeSimulated: false, live: { ...evidence, level: 'gray', modelTime: null } });
    expect(unknown.zones.filter(z => z.source === 'live-model').map(z => displayLevel(z).level)).toEqual(['gray']);
    const noEvidence = buildBeachMapModel({ beachId, includeSimulated: false, live: null });
    expect(noEvidence.zones.some(z => z.source === 'simulated' || z.source === 'live-model')).toBe(false);
  });
});

const id = 'rk-beach';
const assessment: RiskAssessmentDto = { beachId: id, level: 'green', score: 0, assessmentStatus: 'provisional',
  reasons: ['Fixture only'], provenance: 'live-model', disclaimer: 'Fixture' };
const good = (over: Partial<RiskAssessmentDto> = {}): MapRiskResource => ({
  kind: 'ok', data: { assessment: { ...assessment, ...over }, evidence: {
    source: 'fixture', provenance: 'live-model', modelTime: evidence.modelTime,
    fetchedAt: evidence.modelTime!, modelAgeSeconds: 0, cache: 'fixture', warning: null,
  } },
});
const modelFor = (state: MapRiskResource, demo = false) =>
  buildBeachMapModel({ beachId: id, includeSimulated: demo, live: liveEvidenceForBeach(id, state) });

describe('Phase 10F.3: data provenance and presentation', () => {
  it('never labels demonstration mode as live even if forecast data is available', () => {
    const state = good();
    const presentation = mapPresentation(modelFor(state, true), state);
    expect(presentation.title).toBe('Demonstration mode');
    expect(presentation.detail).toMatch(/not real conditions/i);
    expect(presentation.retry).toBe(false);
  });
  it('distinguishes loading, valid forecasts and insufficient evidence', () => {
    const loading = { kind: 'loading' } as const;
    expect(mapPresentation(modelFor(loading), loading).title).toMatch(/loading/i);
    const valid = good();
    expect(mapPresentation(modelFor(valid), valid).title).toMatch(/modelled forecast/i);
    const insufficient = good({ assessmentStatus: 'insufficient-evidence', provenance: 'unavailable' });
    expect(liveEvidenceForBeach(id, insufficient)?.level).toBe('gray');
    expect(mapPresentation(modelFor(insufficient), insufficient).title).toMatch(/unassessed/i);
  });
  it('fails closed on wrong-beach data and failed forecasts', () => {
    const wrong = good({ beachId: 'om-beach' });
    expect(liveEvidenceForBeach(id, wrong)).toBeNull();
    expect(modelFor(wrong).zones).toEqual([]);
    const failed = { kind: 'error', message: 'network failure', body: { assessment } } as const;
    expect(liveEvidenceForBeach(id, failed)?.level).toBe('gray');
    expect(mapPresentation(modelFor(failed), failed)).toMatchObject({ title: 'Live mode · forecast unavailable', retry: true });
  });
  it('keeps a confirmed critical hazard visible even if the forecast failed', () => {
    const failed: MapRiskResource = { kind: 'error', message: 'unavailable', body: {
      assessment: { ...assessment, level: 'red', assessmentStatus: 'override', provenance: 'authority-entered' },
    } };
    const model = modelFor(failed);
    expect(model.zones[0].source).toBe('authority');
    expect(displayLevel(model.zones[0]).level).toBe('red');
    expect(mapPresentation(model, failed).title).toMatch(/confirmed hazard/i);
  });
  it('does not present an invalid response as a live forecast', () => {
    const malformed = { kind: 'ok', data: null } as unknown as MapRiskResource;
    expect(liveEvidenceForBeach(id, malformed)).toBeNull();
    expect(mapPresentation(modelFor(malformed), malformed).title).toMatch(/unavailable/i);
  });
});

describe('Phase 10F.3: mobile overlay placement', () => {
  const viewport = { left: 10, top: 100, right: 370, bottom: 440 };
  it('does not reserve imagery space for controls above or information below the map', () => {
    const occupied = occupiedOverlaySpace(viewport, {
      title: { left: 10, top: 0, right: 370, bottom: 50 },
      controls: { left: 10, top: 50, right: 370, bottom: 100 },
      note: { left: 10, top: 440, right: 370, bottom: 480 },
      attribution: { left: 10, top: 480, right: 370, bottom: 500 },
    });
    expect(occupied).toEqual({ top: 0, right: 0, bottom: 0 });
    expect(fitPadding(360, 340, occupied)).toEqual({ paddingTopLeft: [28, 28], paddingBottomRight: [28, 28] });
  });
  it('preserves spacing for the actual overlapping desktop controls', () => {
    expect(occupiedOverlaySpace(viewport, {
      title: { left: 20, top: 110, right: 200, bottom: 160 },
      controls: { left: 320, top: 110, right: 360, bottom: 300 },
      note: { left: 20, top: 380, right: 220, bottom: 420 },
      attribution: { left: 40, top: 425, right: 370, bottom: 440 },
    })).toEqual({ top: 60, right: 50, bottom: 60 });
  });
  it('clips partially overlapping elements to the imagery viewport', () => {
    expect(clipOverlay(viewport, { left: -10, top: 90, right: 100, bottom: 120 }))
      .toEqual({ left: 0, top: 0, right: 90, bottom: 20 });
  });
});
