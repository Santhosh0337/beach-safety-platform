import { normalizeUtcTimestamp } from './service.js';
import { MAX_GRID_DISTANCE_KM, candidatePoints, coordinateProblem, distanceKm, gridProblem, type Candidate } from './seaCells.js';
import type { BeachCoordinates, MarineConditions } from '../types/marine.js';

export { MAX_GRID_DISTANCE_KM, distanceKm };

const MARINE_API_URL = 'https://marine-api.open-meteo.com/v1/marine';
const REQUEST_TIMEOUT_MS = 10_000;
/** A model time further ahead than this is treated as invalid rather than as a forecast. */
const MAX_FUTURE_MS = 6 * 60 * 60 * 1000;

/**
 * Physical plausibility limits for the Indian region. A value outside its limit is dropped to null
 * and noted, never clamped or replaced.
 */
const LIMITS = {
  wave_height: { min: 0, max: 20 },
  wave_period: { min: 0, max: 30 },
  wave_direction: { min: 0, max: 360 },
  wind_wave_height: { min: 0, max: 20 },
  swell_wave_height: { min: 0, max: 20 },
  swell_wave_period: { min: 0, max: 30 },
  swell_wave_direction: { min: 0, max: 360 },
  sea_surface_temperature: { min: 10, max: 40 },
} as const;

type Field = keyof typeof LIMITS;

interface MarineApiResponse {
  latitude: number;
  longitude: number;
  current?: { time?: string } & Partial<Record<Field, number | null>>;
}

/** The provider cannot give a reliable forecast for this location. Not a transient failure. */
export class MarineCoverageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MarineCoverageError';
  }
}

class HttpClientError extends Error {}

async function fetchMarineApi(url: URL): Promise<MarineApiResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) {
      const message = `Open-Meteo returned HTTP ${response.status}`;
      // A 4xx means this request point was refused (for example no data there): try another point.
      // 5xx, timeouts and network errors are transient and are not retried at other points.
      if (response.status >= 400 && response.status < 500) throw new HttpClientError(message);
      throw new Error(message);
    }
    return (await response.json()) as MarineApiResponse;
  } finally {
    clearTimeout(timeout);
  }
}

function buildUrl(point: Candidate): URL {
  const url = new URL(MARINE_API_URL);
  url.searchParams.set('latitude', point.latitude.toFixed(5));
  url.searchParams.set('longitude', point.longitude.toFixed(5));
  url.searchParams.set('current', Object.keys(LIMITS).join(','));
  url.searchParams.set('timezone', 'UTC');
  url.searchParams.set('cell_selection', 'sea');
  return url;
}

function checked(current: NonNullable<MarineApiResponse['current']>, field: Field, notes: string[]): number | null {
  const value = current[field];
  if (value === null || value === undefined) return null;
  const { min, max } = LIMITS[field];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    notes.push(`${field} returned an invalid value and was ignored`);
    return null;
  }
  return value;
}

/** Validates one provider answer for one beach. Returns a record, or the reason it was refused. */
function accept(
  beach: BeachCoordinates,
  point: Candidate,
  response: MarineApiResponse,
  nowMs: number,
): { record: MarineConditions } | { reason: string } {
  const current = response.current;
  if (!current?.time) return { reason: 'Open-Meteo returned no current marine timestamp' };

  const modelTime = normalizeUtcTimestamp(current.time);
  if (modelTime === null) return { reason: 'Open-Meteo returned an unreadable model timestamp' };
  if (Date.parse(modelTime) - nowMs > MAX_FUTURE_MS) return { reason: 'Open-Meteo returned a model timestamp in the future' };

  const problem = gridProblem(beach, response.latitude, response.longitude);
  if (problem) return { reason: problem };

  const notes: string[] = [];
  const v = (field: Field) => checked(current, field, notes);
  const waveHeight = v('wave_height');
  const wavePeriod = v('wave_period');
  const seaTemp = v('sea_surface_temperature');

  // No usable primary measurement: unavailable, not an empty "available" record.
  if (waveHeight === null && wavePeriod === null && seaTemp === null) {
    return { reason: 'Open-Meteo returned no usable marine values for this location' };
  }

  return {
    record: {
      beachId: beach.beachId,
      source: 'open-meteo-marine',
      status: 'available',
      coordinates: { latitude: response.latitude, longitude: response.longitude },
      observedAt: current.time,
      fetchedAt: new Date(nowMs).toISOString(),
      waveHeightM: waveHeight,
      wavePeriodSeconds: wavePeriod,
      waveDirectionDegrees: v('wave_direction'),
      windWaveHeightM: v('wind_wave_height'),
      swellWaveHeightM: v('swell_wave_height'),
      swellWavePeriodSeconds: v('swell_wave_period'),
      swellWaveDirectionDegrees: v('swell_wave_direction'),
      seaSurfaceTemperatureC: seaTemp,
      provenance: 'modelled-forecast',
      attribution: 'Open-Meteo Marine API',
      requestPoint: { latitude: point.latitude, longitude: point.longitude },
      gridSelection: point.selection,
      gridDistanceKm: Math.round(distanceKm(beach.latitude, beach.longitude, response.latitude, response.longitude) * 10) / 10,
      qualityNotes: notes,
    },
  };
}

/**
 * Requests modelled marine conditions for a beach, selecting the model grid point from its
 * coordinates. Throws MarineCoverageError when no reliable grid point exists for the location, and
 * a plain Error for transient provider failures (the caller may retry those later).
 */
export async function fetchMarineConditions(beach: BeachCoordinates, nowMs: number = Date.now()): Promise<MarineConditions> {
  const bad = coordinateProblem(beach.latitude, beach.longitude);
  if (bad) throw new MarineCoverageError(`Invalid beach location: ${bad}`);

  const reasons: string[] = [];
  for (const point of candidatePoints(beach)) {
    const label = point.selection === 'nearest-sea-cell' ? 'nearest sea cell' : `offshore probe ${point.offsetKm} km`;
    let response: MarineApiResponse;
    try {
      response = await fetchMarineApi(buildUrl(point));
    } catch (error) {
      if (error instanceof HttpClientError) {
        reasons.push(`${label}: ${error.message}`);
        continue;
      }
      throw error;
    }

    const result = accept(beach, point, response, nowMs);
    if ('record' in result) return result.record;
    reasons.push(`${label}: ${result.reason}`);
  }

  throw new MarineCoverageError(`No reliable model grid point for this beach. ${reasons.join('; ')}`);
}
