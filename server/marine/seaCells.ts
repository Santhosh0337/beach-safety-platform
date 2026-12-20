import {
  angleDiffDeg,
  bearingDeg,
  destinationPoint,
  distanceKm,
  seawardBearing,
} from '../../shared/geo/coast.js';
import type { BeachCoordinates } from '../types/marine.js';

/**
 * Coordinate-driven selection and validation of the marine model grid point for a beach.
 *
 * A beach reference point is on land or on the shoreline, while a wave model only has values on
 * sea cells, so the point sent to the provider and the grid point it answers with are not the same
 * as the beach point. Method:
 *   1. Ask for the beach point itself with cell_selection=sea. The provider snaps to the nearest
 *      cell it treats as sea.
 *   2. If that answer is unusable AND the beach has a known seaward bearing, probe points offshore
 *      along that beach's own bearing (not a fixed direction for every beach).
 *   3. Every answer is validated against the beach: grid distance, and which side of the coast it
 *      lies on. Anything else is rejected, and no location is invented.
 */

/** Largest beach-to-grid distance accepted. Wave model cells are roughly 10 to 30 km wide. */
export const MAX_GRID_DISTANCE_KM = 40;
/** Offshore probe distances, used only when the beach has a seaward bearing. */
export const OFFSHORE_PROBE_KM: readonly number[] = [10, 25];
/** Closer than this, the bearing from beach to grid point is meaningless and is not checked. */
const MIN_KM_FOR_SIDE_CHECK = 3;
/** A grid point more than this far from the seaward bearing is treated as landward or alongshore. */
const MAX_BEARING_OFFSET_DEG = 100;

/** Rough bounds of the Indian coast and island groups. Outside this, coverage is not attempted. */
const BOUNDS = { minLat: 5, maxLat: 25, minLng: 66, maxLng: 95 } as const;

export interface Candidate {
  latitude: number;
  longitude: number;
  selection: 'nearest-sea-cell' | 'offshore-probe';
  offsetKm: number;
}

export function coordinateProblem(latitude: unknown, longitude: unknown): string | null {
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return 'coordinates are not finite numbers';
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return 'coordinates are outside the valid latitude and longitude range';
  }
  if (latitude < BOUNDS.minLat || latitude > BOUNDS.maxLat || longitude < BOUNDS.minLng || longitude > BOUNDS.maxLng) {
    return 'coordinates are outside the Indian coastal region this service covers';
  }
  return null;
}

export function candidatePoints(beach: BeachCoordinates): Candidate[] {
  const candidates: Candidate[] = [
    { latitude: beach.latitude, longitude: beach.longitude, selection: 'nearest-sea-cell', offsetKm: 0 },
  ];
  const bearing = seawardBearing(beach.beachId);
  if (bearing !== undefined) {
    for (const km of OFFSHORE_PROBE_KM) {
      const point = destinationPoint(beach.latitude, beach.longitude, bearing, km);
      candidates.push({ ...point, selection: 'offshore-probe', offsetKm: km });
    }
  }
  return candidates;
}

/** Returns why a model grid point is not acceptable for this beach, or null when it is. */
export function gridProblem(beach: BeachCoordinates, gridLat: unknown, gridLng: unknown): string | null {
  const problem = coordinateProblem(gridLat, gridLng);
  if (problem) return `model grid point is invalid (${problem})`;

  const lat = gridLat as number;
  const lng = gridLng as number;
  const km = distanceKm(beach.latitude, beach.longitude, lat, lng);
  if (km > MAX_GRID_DISTANCE_KM) {
    return `model grid point too far from the requested location (${km.toFixed(1)} km, limit ${MAX_GRID_DISTANCE_KM} km)`;
  }

  const seaward = seawardBearing(beach.beachId);
  if (seaward !== undefined && km >= MIN_KM_FOR_SIDE_CHECK) {
    const offset = angleDiffDeg(bearingDeg(beach.latitude, beach.longitude, lat, lng), seaward);
    if (offset > MAX_BEARING_OFFSET_DEG) {
      return `model grid point lies on the landward side of the beach (${offset.toFixed(0)}° from the seaward direction)`;
    }
  }
  return null;
}

export { distanceKm };
