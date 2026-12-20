import { describe, expect, it } from 'vitest';
import { getBeach } from '../shared/geo/beaches';
import { distanceKm } from '../shared/geo/coast';
import { buildBeachMapModel, type LiveEvidence } from '../shared/geo/mapModel';
import { BAND, getShoreline, pointInRing, ringIsSimple } from '../shared/geo/shoreline';
import { zoneLabelPoint } from '../src/features/map/zoneLabels';

const evidence: LiveEvidence = { level: 'gray', reasons: ['Synthetic test evidence only'], modelTime: null, authorityEntered: false };

describe('mapped shoreline integration (retrieved coastline dataset)', () => {
  for (const id of ['marina-chennai', 'palolem', 'rk-beach', 'rushikonda', 'mahabalipuram', 'digha']) {
    it(`preserves mapped geometry, complete sections, live separation and fit for ${id}`, () => {
      const shore = getShoreline(id);
      expect(shore?.source).toBe('osm-coastline');
      const demo = buildBeachMapModel({ beachId: id, includeSimulated: true, live: evidence });
      const live = buildBeachMapModel({ beachId: id, includeSimulated: false, live: evidence });
      expect(demo.zones.map(z => z.section)).toEqual(['A','B','C','D']);
      expect(live.zones).toHaveLength(1);
      expect(live.zones[0].section).toBeUndefined();
      expect(live.zones[0].source).toBe('live-model');
      for (const model of [demo, live]) {
        expect(model.geometry.accuracy).toBe('derived-from-osm');
        expect(model.geometry.bounds).not.toBeNull();
        const [[south,west],[north,east]] = model.geometry.bounds!;
        for (const z of model.zones) {
          expect(z.geometry.type).toBe('Polygon');
          if (z.geometry.type !== 'Polygon') throw new Error('missing polygon');
          const ring = z.geometry.coordinates[0];
          expect(ringIsSimple(ring)).toBe(true);
          const label = zoneLabelPoint(z);
          expect(label).not.toBeNull();
          expect(pointInRing([label![1],label![0]],ring)).toBe(true);
          for (const [lng,lat] of ring) {
            expect(lng).toBeGreaterThanOrEqual(west);
            expect(lng).toBeLessThanOrEqual(east);
            expect(lat).toBeGreaterThanOrEqual(south);
            expect(lat).toBeLessThanOrEqual(north);
          }
        }
      }
      const key = (p: number[]) => p.join(',');
      const demoVertices = new Set(demo.zones.flatMap(z => z.geometry.type === 'Polygon' ? z.geometry.coordinates[0].map(key) : []));
      if (live.zones[0].geometry.type !== 'Polygon') throw new Error('missing live polygon');
      expect(live.zones[0].geometry.coordinates[0].every(p => demoVertices.has(key(p)))).toBe(true);
    });
  }

  for (const id of ['marina-chennai','palolem']) {
    it(`keeps the nominal full width and mapped shoreline endpoints at ${id}`, () => {
      const line = getShoreline(id)!;
      const model = buildBeachMapModel({ beachId:id, includeSimulated:true, live:null });
      expect(model.zones).toHaveLength(4);
      const first = model.zones[0].geometry;
      const last = model.zones[3].geometry;
      if (first.type !== 'Polygon' || last.type !== 'Polygon') throw new Error('missing polygon');
      const start=line.points[0], end=line.points[line.points.length-1];
      const a=first.coordinates[0], d=last.coordinates[0];
      const near=(p:number[],q:number[])=>distanceKm(p[1],p[0],q[1],q[0])*1000;
      expect(Math.abs(near(start,a[0])-BAND.seawardM)).toBeLessThan(2);
      expect(Math.abs(near(start,a[a.length-2])-BAND.landwardM)).toBeLessThan(2);
      const mid=(d.length-1)/2;
      expect(Math.abs(near(end,d[mid-1])-BAND.seawardM)).toBeLessThan(2);
      expect(Math.abs(near(end,d[mid])-BAND.landwardM)).toBeLessThan(2);
    });
  }

  it('does not borrow another beach’s geometry or substitute a straight mapped fallback', () => {
    const wrong=getShoreline('palolem');
    expect(getBeach('rushikonda')).toBeDefined();
    const model=buildBeachMapModel({beachId:'rushikonda',includeSimulated:true,live:evidence},()=>wrong);
    expect(model.zones).toEqual([]);
    expect(model.geometry.available).toBe(false);
  });

  it('explicitly reports unresolved Om Beach geometry and suppresses live polygons if the partition fails', () => {
    const demo=buildBeachMapModel({beachId:'om-beach',includeSimulated:true,live:null});
    const live=buildBeachMapModel({beachId:'om-beach',includeSimulated:false,live:evidence});
    expect(demo.geometry.source).toBe('osm-coastline');
    if (demo.zones.length===0) {
      expect(demo.emptyMessage).toMatch(/overlay unavailable/i);
      expect(live.zones).toEqual([]);
      expect(live.emptyMessage).toMatch(/geometry is unavailable/i);
    } else {
      // A later, reviewed coastline correction may make all four sections possible.
      expect(demo.zones).toHaveLength(4);
      expect(live.zones).toHaveLength(1);
    }
  });
});
