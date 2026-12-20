import { describe, expect, it } from 'vitest';
import { MARINE_BEACHES, getMarineBeach } from '../server/marine/beaches';
import { MAX_GRID_DISTANCE_KM, distanceKm, fetchMarineConditions } from '../server/marine/openMeteo';
import { createMarineService } from '../server/marine/service';
import type { MarineConditions } from '../server/types/marine';
import { BEACHES } from '../shared/geo/beaches';
import { destinationPoint, seawardBearing } from '../shared/geo/coast';

describe('marine beaches come from the central registry', () => {
  it('keeps the existing ids and coordinates working', () => {
    expect(getMarineBeach('rushikonda')).toEqual({ beachId: 'rushikonda', latitude: 17.7825, longitude: 83.3851 });
    expect(getMarineBeach('rk-beach')).toEqual({ beachId: 'rk-beach', latitude: 17.7142, longitude: 83.3236 });
  });

  it('resolves every marine-supported registered beach with its registry coordinates', () => {
    expect(MARINE_BEACHES).toHaveLength(BEACHES.filter((b) => b.active && b.marineDataSupported).length);
    for (const beach of BEACHES) {
      const resolved = getMarineBeach(beach.id);
      expect(resolved?.latitude).toBe(beach.lat);
      expect(resolved?.longitude).toBe(beach.lng);
    }
  });

  it('rejects unregistered ids', () => {
    for (const bad of ['', 'atlantis', 'toString', '__proto__', 'RUSHIKONDA']) {
      expect(getMarineBeach(bad)).toBeUndefined();
    }
  });
});

function gridFor(beachId: string): { latitude: number; longitude: number } {
  const beach = BEACHES.find((b) => b.id === beachId);
  const bearing = seawardBearing(beachId);
  if (!beach || bearing === undefined) throw new Error(`no beach ${beachId}`);
  return destinationPoint(beach.lat, beach.lng, bearing, 5);
}

function record(beachId: string, wave: number): MarineConditions {
  return {
    beachId,
    source: 'open-meteo-marine',
    status: 'available',
    // A plausible grid point 5 km seaward of the beach, as a real stored record would carry.
    coordinates: gridFor(beachId),
    observedAt: new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    waveHeightM: wave,
    wavePeriodSeconds: null,
    waveDirectionDegrees: null,
    windWaveHeightM: null,
    swellWaveHeightM: null,
    swellWavePeriodSeconds: null,
    swellWaveDirectionDegrees: null,
    seaSurfaceTemperatureC: null,
    provenance: 'modelled-forecast',
    attribution: 'Open-Meteo Marine API',
  };
}

describe('marine service with several beaches', () => {
  function setup() {
    const stored = new Map<string, MarineConditions>();
    const fetched: string[] = [];
    const service = createMarineService({
      resolveBeach: getMarineBeach,
      fetchFresh: async (beach) => {
        fetched.push(beach.beachId);
        return record(beach.beachId, beach.beachId === 'rushikonda' ? 1.1 : 2.2);
      },
      loadLatest: async (id) => stored.get(id) ?? null,
      save: async (conditions) => {
        stored.set(conditions.beachId, conditions);
      },
      now: () => Date.now(),
    });
    return { service, stored, fetched };
  }

  it('serves a newly registered beach', async () => {
    const { service } = setup();
    const result = await service.getConditions('marina-chennai');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.body.beachId).toBe('marina-chennai');
      expect(result.body.data.waveHeightM).toBe(2.2);
    }
  });

  it('returns 404 for unregistered ids and 400 for a missing id', async () => {
    const { service, fetched } = setup();
    const unknown = await service.getConditions('atlantis');
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.httpStatus).toBe(404);
    const missing = await service.getConditions(null);
    if (!missing.ok) expect(missing.httpStatus).toBe(400);
    expect(fetched).toHaveLength(0);
  });

  it('isolates cached records by beach id: another beach never gets the previous reading', async () => {
    const { service, stored, fetched } = setup();
    const first = await service.getConditions('rushikonda');
    const second = await service.getConditions('marina-chennai');
    const firstAgain = await service.getConditions('rushikonda');

    expect(first.ok && first.body.data.waveHeightM).toBe(1.1);
    expect(second.ok && second.body.data.waveHeightM).toBe(2.2);
    expect(second.ok && second.body.beachId).toBe('marina-chennai');
    expect(firstAgain.ok && firstAgain.body.data.waveHeightM).toBe(1.1);
    expect(firstAgain.ok && firstAgain.body.cache).toBe('hit');
    expect(fetched).toEqual(['rushikonda', 'marina-chennai']);
    expect([...stored.keys()].sort()).toEqual(['marina-chennai', 'rushikonda']);
  });
});

describe('Open-Meteo adapter guards', () => {
  const beach = { beachId: 'marina-chennai', latitude: 13.0542, longitude: 80.2837 };

  async function withFetch(payload: unknown, run: () => Promise<void>) {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: true, status: 200, json: async () => payload })) as unknown as typeof fetch;
    try {
      await run();
    } finally {
      globalThis.fetch = original;
    }
  }

  async function outcome(): Promise<{ record?: MarineConditions; error?: string }> {
    try {
      return { record: await fetchMarineConditions(beach) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  }

  const base = { latitude: 13.1, longitude: 80.4, current: { time: '2026-10-31T10:00', wave_height: 0.9, wave_period: 7.5, sea_surface_temperature: 28.1 } };

  it('keeps missing fields null and never turns them into zero', async () => {
    await withFetch({ ...base, current: { ...base.current, wave_period: null } }, async () => {
      const { record: r } = await outcome();
      expect(r?.wavePeriodSeconds).toBeNull();
      expect(r?.waveHeightM).toBe(0.9);
      expect(r?.swellWaveHeightM).toBeNull();
    });
  });

  it('reports unavailable when the provider returns no usable values', async () => {
    await withFetch({ ...base, current: { time: '2026-10-31T10:00', wave_height: null, wave_period: null, sea_surface_temperature: null } }, async () => {
      const result = await outcome();
      expect(result.record).toBeUndefined();
      expect(result.error).toContain('no usable marine values');
    });
  });

  it('refuses a forecast whose model grid point is far from the beach', async () => {
    await withFetch({ ...base, latitude: 9.0, longitude: 77.0 }, async () => {
      const result = await outcome();
      expect(result.record).toBeUndefined();
      expect(result.error).toContain('too far');
    });
  });

  it('measures great-circle distance', () => {
    expect(Math.round(distanceKm(13, 80, 13, 80))).toBe(0);
    const d = distanceKm(17.7825, 83.3851, 17.79, 83.46);
    expect(d > 5 && d < 12).toBe(true);
    expect(MAX_GRID_DISTANCE_KM).toBe(40);
  });
});
