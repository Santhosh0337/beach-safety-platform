import { afterEach, describe, expect, it } from 'vitest';
import { getMarineBeach } from '../server/marine/beaches';
import { MarineCoverageError, fetchMarineConditions } from '../server/marine/openMeteo';
import { OFFSHORE_PROBE_KM, candidatePoints, coordinateProblem, gridProblem } from '../server/marine/seaCells';
import { COVERAGE_BACKOFF_MS, createMarineService, isUsableRecord } from '../server/marine/service';
import type { MarineConditions } from '../server/types/marine';
import { BEACHES } from '../shared/geo/beaches';
import { beachesMissingBearing, destinationPoint, seawardBearing } from '../shared/geo/coast';

/** The ten beaches requested for the coverage check (Marina is registered as marina-chennai). */
const REQUESTED = ['rushikonda', 'rk-beach', 'marina-chennai', 'varkala', 'baga', 'juhu', 'gokarna', 'puri', 'digha', 'mandvi'];

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface Sent {
  lat: number;
  lng: number;
  url: URL;
}

function modelTime(): string {
  return new Date().toISOString().slice(0, 16); // provider style: no zone suffix
}

type Responder = (lat: number, lng: number, call: number) => { status?: number; body?: unknown };

/** Fake Open-Meteo: records requests and answers with a function of the requested point. */
function fakeProvider(responder: Responder): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = (async (input: unknown) => {
    const url = new URL(String(input));
    const lat = Number(url.searchParams.get('latitude'));
    const lng = Number(url.searchParams.get('longitude'));
    sent.push({ lat, lng, url });
    const { status = 200, body } = responder(lat, lng, sent.length);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  }) as unknown as typeof fetch;
  return sent;
}

/** Snap to a 1/12 degree lattice, like a model grid, and answer with plausible values. */
function snapped(overrides: Record<string, unknown> = {}) {
  return (lat: number, lng: number) => ({
    body: {
      latitude: Math.round(lat * 12) / 12,
      longitude: Math.round(lng * 12) / 12,
      current: {
        time: modelTime(),
        wave_height: 0.9,
        wave_period: 7.5,
        wave_direction: 120,
        wind_wave_height: 0.3,
        swell_wave_height: 0.7,
        swell_wave_period: 8,
        swell_wave_direction: 125,
        sea_surface_temperature: 28.4,
        ...overrides,
      },
    },
  });
}

function beachOf(id: string) {
  const beach = getMarineBeach(id);
  if (!beach) throw new Error(`beach ${id} not registered`);
  return beach;
}

describe('coordinate-driven marine requests', () => {
  it('registers every requested beach and gives every registered beach a seaward bearing', () => {
    for (const id of REQUESTED) expect(getMarineBeach(id)).toBeDefined();
    expect(beachesMissingBearing()).toEqual([]);
  });

  it('serves every registered beach from its own coordinates, with a validated grid point', async () => {
    fakeProvider(snapped());
    for (const beach of BEACHES) {
      const record = await fetchMarineConditions(beachOf(beach.id));
      expect(record.beachId).toBe(beach.id);
      expect(record.source).toBe('open-meteo-marine');
      expect(record.provenance).toBe('modelled-forecast');
      expect(gridProblem(beachOf(beach.id), record.coordinates.latitude, record.coordinates.longitude)).toBeNull();
      expect(record.requestPoint).toBeDefined();
      expect(record.gridDistanceKm).toBeDefined();
      expect(record.waveHeightM).toBe(0.9);
    }
  });

  it('asks the provider about the beach point first, using sea-cell selection', async () => {
    const sent = fakeProvider(snapped());
    const beach = beachOf('juhu');
    await fetchMarineConditions(beach);
    expect(sent[0].lat).toBeCloseTo(beach.latitude, 4);
    expect(sent[0].lng).toBeCloseTo(beach.longitude, 4);
    expect(sent[0].url.searchParams.get('cell_selection')).toBe('sea');
  });

  it('places offshore probes along each beach\u2019s own bearing, not one fixed direction', () => {
    const east = candidatePoints(beachOf('marina-chennai'));
    const west = candidatePoints(beachOf('baga'));
    expect(east).toHaveLength(1 + OFFSHORE_PROBE_KM.length);
    expect(east[1].longitude > beachOf('marina-chennai').longitude).toBe(true); // east coast: probe goes east
    expect(west[1].longitude < beachOf('baga').longitude).toBe(true); // west coast: probe goes west
    expect(seawardBearing('digha')).not.toBe(seawardBearing('baga'));
  });
});

describe('grid-point selection and validation', () => {
  const marina = beachOf('marina-chennai');

  it('accepts a nearby seaward grid point', () => {
    const g = destinationPoint(marina.latitude, marina.longitude, 90, 8);
    expect(gridProblem(marina, g.latitude, g.longitude)).toBeNull();
  });

  it('rejects a grid point on the landward side of the coast', () => {
    const g = destinationPoint(marina.latitude, marina.longitude, 270, 12);
    expect(gridProblem(marina, g.latitude, g.longitude)).toContain('landward');
  });

  it('rejects a grid point that is too far away', () => {
    const g = destinationPoint(marina.latitude, marina.longitude, 90, 60);
    expect(gridProblem(marina, g.latitude, g.longitude)).toContain('too far');
  });

  it('rejects grid points that are not valid coordinates', () => {
    expect(gridProblem(marina, Number.NaN, 80)).toContain('invalid');
    expect(gridProblem(marina, 13, undefined)).toContain('invalid');
    expect(gridProblem(marina, 120, 80)).toContain('invalid');
  });

  it('falls back to an offshore probe when the nearest cell is on the wrong side', async () => {
    const landward = destinationPoint(marina.latitude, marina.longitude, 270, 12);
    fakeProvider((lat, lng, call) =>
      call === 1
        ? { body: { latitude: landward.latitude, longitude: landward.longitude, current: { time: modelTime(), wave_height: 1, wave_period: 6 } } }
        : snapped()(lat, lng),
    );
    const record = await fetchMarineConditions(marina);
    expect(record.gridSelection).toBe('offshore-probe');
  });
});

describe('invalid coordinates and unsupported locations', () => {
  it('rejects invalid coordinates without calling the provider', async () => {
    const sent = fakeProvider(snapped());
    for (const [latitude, longitude] of [[Number.NaN, 80], [95, 80], [13, 200], [0, 0], [51.5, -0.1]]) {
      let error: unknown = null;
      try {
        await fetchMarineConditions({ beachId: 'marina-chennai', latitude, longitude });
      } catch (e) {
        error = e;
      }
      expect(error instanceof MarineCoverageError).toBe(true);
    }
    expect(sent).toHaveLength(0);
    expect(coordinateProblem(13, 80)).toBeNull();
  });

  it('reports no coverage when every grid point is too far, and tries no other beach', async () => {
    const sent = fakeProvider(() => ({ body: { latitude: 9, longitude: 77, current: { time: modelTime(), wave_height: 1 } } }));
    let error: Error | null = null;
    try {
      await fetchMarineConditions(beachOf('marina-chennai'));
    } catch (e) {
      error = e as Error;
    }
    expect(error instanceof MarineCoverageError).toBe(true);
    expect(error?.message).toContain('too far');
    expect(sent).toHaveLength(1 + OFFSHORE_PROBE_KM.length);
  });

  it('treats an HTTP 4xx as no data at that point, but an HTTP 5xx as a transient failure', async () => {
    fakeProvider(() => ({ status: 400, body: {} }));
    let coverage: unknown = null;
    try {
      await fetchMarineConditions(beachOf('puri'));
    } catch (e) {
      coverage = e;
    }
    expect(coverage instanceof MarineCoverageError).toBe(true);

    const sent = fakeProvider(() => ({ status: 503, body: {} }));
    let transient: unknown = null;
    try {
      await fetchMarineConditions(beachOf('puri'));
    } catch (e) {
      transient = e;
    }
    expect(transient instanceof MarineCoverageError).toBe(false);
    expect(sent).toHaveLength(1);
  });
});

describe('value validation', () => {
  it('drops out-of-range values to null and records why, never clamping or inventing', async () => {
    fakeProvider(snapped({ wave_height: 250, wave_direction: 400, sea_surface_temperature: -5 }));
    const record = await fetchMarineConditions(beachOf('varkala'));
    expect(record.waveHeightM).toBeNull();
    expect(record.waveDirectionDegrees).toBeNull();
    expect(record.seaSurfaceTemperatureC).toBeNull();
    expect(record.wavePeriodSeconds).toBe(7.5);
    expect(record.qualityNotes?.length).toBe(3);
  });

  it('keeps missing fields null instead of zero', async () => {
    fakeProvider(snapped({ wave_period: null, swell_wave_height: undefined }));
    const record = await fetchMarineConditions(beachOf('gokarna'));
    expect(record.wavePeriodSeconds).toBeNull();
    expect(record.swellWaveHeightM).toBeNull();
  });

  it('refuses an answer with no usable primary measurement', async () => {
    fakeProvider(snapped({ wave_height: null, wave_period: null, sea_surface_temperature: null }));
    let error: Error | null = null;
    try {
      await fetchMarineConditions(beachOf('digha'));
    } catch (e) {
      error = e as Error;
    }
    expect(error?.message).toContain('no usable marine values');
  });

  it('refuses a missing, unreadable or future model time', async () => {
    for (const time of [undefined, 'not a time', new Date(Date.now() + 48 * 3600_000).toISOString().slice(0, 16)]) {
      fakeProvider(snapped({ time }));
      let error: unknown = null;
      try {
        await fetchMarineConditions(beachOf('mandvi'));
      } catch (e) {
        error = e;
      }
      expect(error instanceof MarineCoverageError).toBe(true);
    }
  });

  it('keeps the model time and the retrieval time separate', async () => {
    fakeProvider(snapped({ time: '2026-10-30T10:00' }));
    const record = await fetchMarineConditions(beachOf('baga'));
    expect(record.observedAt).toBe('2026-10-30T10:00');
    expect(record.fetchedAt).not.toBe(record.observedAt);
    expect(Number.isNaN(Date.parse(record.fetchedAt))).toBe(false);
  });
});

function memoryService(opts: { stored?: Map<string, MarineConditions>; now?: () => number } = {}) {
  const stored = opts.stored ?? new Map<string, MarineConditions>();
  const calls: string[] = [];
  const service = createMarineService({
    resolveBeach: getMarineBeach,
    fetchFresh: async (beach) => {
      calls.push(beach.beachId);
      return fetchMarineConditions(beach);
    },
    loadLatest: async (id) => stored.get(id) ?? null,
    save: async (c) => {
      stored.set(c.beachId, c);
    },
    now: opts.now ?? (() => Date.now()),
  });
  return { service, stored, calls };
}

describe('cache isolation and beach switching', () => {
  it('never shows one beach\u2019s forecast for another, however the calls interleave', async () => {
    fakeProvider((lat, lng) => snapped({ wave_height: lat > 15 ? 0.5 : 2.0 })(lat, lng));
    const { service } = memoryService();
    const [a, b] = await Promise.all([service.getConditions('rushikonda'), service.getConditions('marina-chennai')]);
    const a2 = await service.getConditions('rushikonda');
    expect(a.ok && a.body.beachId).toBe('rushikonda');
    expect(a.ok && a.body.data.waveHeightM).toBe(0.5);
    expect(b.ok && b.body.beachId).toBe('marina-chennai');
    expect(b.ok && b.body.data.waveHeightM).toBe(2);
    expect(a2.ok && a2.body.cache).toBe('hit');
    expect(a2.ok && a2.body.data.waveHeightM).toBe(0.5);
  });

  it('ignores a stored record that belongs to a different beach, even if returned for this one', async () => {
    fakeProvider(snapped({ wave_height: 1.1 }));
    const first = memoryService();
    await first.service.getConditions('rushikonda');
    const rushikondaRecord = first.stored.get('rushikonda') as MarineConditions;

    const poisoned = new Map<string, MarineConditions>([['marina-chennai', rushikondaRecord]]);
    const { service, calls } = memoryService({ stored: poisoned });
    const result = await service.getConditions('marina-chennai');
    expect(calls).toEqual(['marina-chennai']); // provider was asked: the foreign record was not served
    expect(result.ok && result.body.beachId).toBe('marina-chennai');
    expect(isUsableRecord(rushikondaRecord, beachOf('marina-chennai'))).toBe(false);
  });

  it('ignores a stored record whose grid point is too far from the beach', async () => {
    fakeProvider(snapped());
    const { stored, service } = memoryService();
    await service.getConditions('juhu');
    const record = stored.get('juhu') as MarineConditions;
    const moved = { ...record, coordinates: { latitude: 9, longitude: 77 } };
    expect(isUsableRecord(moved, beachOf('juhu'))).toBe(false);
    expect(isUsableRecord({ ...record, source: 'other' as never }, beachOf('juhu'))).toBe(false);
    expect(isUsableRecord({ ...record, observedAt: 'garbage' }, beachOf('juhu'))).toBe(false);
  });

  it('keeps grid point, source, model time and retrieval time with every stored record', async () => {
    fakeProvider(snapped());
    const { stored, service } = memoryService();
    await service.getConditions('puri');
    const r = stored.get('puri') as MarineConditions;
    expect(r.beachId).toBe('puri');
    expect(r.source).toBe('open-meteo-marine');
    expect(Number.isFinite(r.coordinates.latitude)).toBe(true);
    expect(r.observedAt.length > 0).toBe(true);
    expect(Number.isNaN(Date.parse(r.fetchedAt))).toBe(false);
  });
});

describe('unavailable states and fallback', () => {
  it('returns an explicit coverage-unavailable result, not retryable, and does not hammer the provider', async () => {
    const sent = fakeProvider(() => ({ body: { latitude: 9, longitude: 77, current: { time: modelTime(), wave_height: 1 } } }));
    let clock = Date.now();
    const { service } = memoryService({ now: () => clock });
    const first = await service.getConditions('digha');
    expect(first.ok).toBe(false);
    if (!first.ok) {
      expect(first.httpStatus).toBe(503);
      expect(first.body.error).toBe('marine_coverage_unavailable');
      expect(first.body.retryable).toBe(false);
      expect(first.body.message).toContain('coverage is unavailable');
    }
    const requests = sent.length;
    clock += 60_000;
    await service.getConditions('digha');
    expect(sent.length).toBe(requests);
    clock += COVERAGE_BACKOFF_MS;
    await service.getConditions('digha');
    expect(sent.length).toBeGreaterThan(requests);
  });

  it('returns a retryable unavailable result for a transient outage with nothing stored', async () => {
    fakeProvider(() => ({ status: 503, body: {} }));
    const { service } = memoryService();
    const result = await service.getConditions('mandvi');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.body.error).toBe('marine_data_unavailable');
      expect(result.body.retryable).toBe(true);
    }
  });

  it('falls back to this beach\u2019s own stored record, flagged, when the provider fails', async () => {
    fakeProvider(snapped());
    const { service, stored } = memoryService({ now: () => Date.now() });
    await service.getConditions('baga');
    const record = stored.get('baga') as MarineConditions;
    stored.set('baga', { ...record, fetchedAt: new Date(Date.now() - 3600_000).toISOString() });

    fakeProvider(() => ({ status: 503, body: {} }));
    const { service: later } = memoryService({ stored });
    const result = await later.getConditions('baga');
    expect(result.ok && result.body.cache).toBe('fallback');
    expect(result.ok && result.body.warning).toContain('Live refresh failed');
    expect(result.ok && result.body.beachId).toBe('baga');
  });

  it('reports old model data as stale', async () => {
    fakeProvider(snapped());
    const { service, stored } = memoryService();
    await service.getConditions('gokarna');
    const record = stored.get('gokarna') as MarineConditions;
    stored.set('gokarna', {
      ...record,
      observedAt: new Date(Date.now() - 6 * 3600_000).toISOString(),
      fetchedAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const { service: later } = memoryService({ stored });
    const result = await later.getConditions('gokarna');
    expect(result.ok && result.body.status).toBe('stale');
  });

  it('exposes grid metadata and never labels the data as a sensor measurement', async () => {
    fakeProvider(snapped());
    const { service } = memoryService();
    const result = await service.getConditions('varkala');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.body.provenance).toBe('modelled-forecast');
      expect(result.body.notice).toContain('not direct sensor observations');
      expect(result.body.data.gridSelection === null).toBe(false);
      expect(typeof result.body.data.gridDistanceKm).toBe('number');
      expect(result.body.data.requestPoint === null).toBe(false);
    }
  });
});
