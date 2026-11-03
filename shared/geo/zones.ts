import { getBeach } from './beaches.js';

/**
 * Shared beach-zone model. One record shape feeds both the visitor map and the authority map, so
 * boundaries and classifications are never duplicated in separate components.
 *
 * SAFETY RULES, enforced by `displayLevel` and covered by tests:
 * - Unknown or unassessed stays gray. Missing data is never converted into a safer colour.
 * - Green (`low`) is shown only for a verified or authority classification that states a reason and
 *   an update time. A low reading alone, a simulated record, or a record without those details is
 *   shown gray instead.
 * - Simulated zones are always labelled simulated and are never presented as live information.
 * - Zone geometry that fails validation is dropped, not repaired or guessed.
 */

export type ZoneClassification = 'low' | 'moderate' | 'high' | 'unknown';
export type ZoneSource = 'verified' | 'authority' | 'simulated';
export type ZoneLevel = 'green' | 'yellow' | 'red' | 'gray';

type Position = [number, number]; // [longitude, latitude] as in GeoJSON
export interface ZonePolygon {
  type: 'Polygon';
  coordinates: Position[][];
}
export interface ZoneMultiPolygon {
  type: 'MultiPolygon';
  coordinates: Position[][][];
}

export interface BeachZone {
  id: string;
  beachId: string;
  name: string;
  geometry: ZonePolygon | ZoneMultiPolygon;
  classification: ZoneClassification;
  source: ZoneSource;
  /** Why the zone has this classification. Required for a green display. */
  reason?: string;
  advisory?: string;
  /** Name of the organisation or record behind a verified or authority zone. */
  sourceName?: string;
  /** ISO 8601 time the classification was last confirmed. */
  updatedAt?: string;
  active: boolean;
}

export const ZONE_LEVEL_LABEL: Record<ZoneLevel, string> = {
  green: 'Lower-risk zone',
  yellow: 'Caution zone',
  red: 'High-risk zone',
  gray: 'Unknown / unassessed',
};

export const ZONE_LEVEL_MEANING: Record<ZoneLevel, string> = {
  green:
    'A verified or authority classification of lower risk, with a stated reason and update time. Never inferred from calm waves alone.',
  yellow: 'A supported caution classification. The reason is shown on the zone.',
  red: 'A verified hazard, authority advisory or clearly labelled demonstration data indicates high risk.',
  gray: 'Unknown, unavailable or unassessed. This is not an indication of safety.',
};

/** Map fill colours. Meaning is also given by the label and legend, never by colour alone. */
export const ZONE_LEVEL_COLOR: Record<ZoneLevel, string> = {
  green: '#059669',
  yellow: '#ca8a04',
  red: '#dc2626',
  gray: '#64748b',
};

function validRing(ring: unknown): boolean {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2) return false;
    const [lng, lat] = point as number[];
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      return false;
    }
  }
  const first = ring[0] as number[];
  const last = ring[ring.length - 1] as number[];
  return first[0] === last[0] && first[1] === last[1];
}

/** Returns a reason string when the geometry is unusable, or null when it is valid. */
export function geometryProblem(geometry: unknown): string | null {
  if (typeof geometry !== 'object' || geometry === null) return 'geometry is missing';
  const g = geometry as { type?: unknown; coordinates?: unknown };
  const polygons =
    g.type === 'Polygon'
      ? [g.coordinates]
      : g.type === 'MultiPolygon' && Array.isArray(g.coordinates)
        ? (g.coordinates as unknown[])
        : null;
  if (polygons === null) return 'geometry must be a Polygon or MultiPolygon';
  if (polygons.length === 0) return 'geometry has no polygons';
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || polygon.length === 0) return 'polygon has no rings';
    for (const ring of polygon) {
      if (!validRing(ring)) return 'ring must be closed with at least 4 valid [longitude, latitude] points';
    }
  }
  return null;
}

export function isValidZone(zone: BeachZone): boolean {
  return (
    zone.id !== '' &&
    zone.name !== '' &&
    getBeach(zone.beachId) !== undefined &&
    geometryProblem(zone.geometry) === null
  );
}

export interface ZoneDisplay {
  level: ZoneLevel;
  /** Set when the stored classification was shown more cautiously than recorded. */
  note?: string;
}

function validDate(value: string | undefined): boolean {
  return value !== undefined && !Number.isNaN(Date.parse(value));
}

/** The colour class a zone is displayed with. See the safety rules at the top of this file. */
export function displayLevel(zone: BeachZone): ZoneDisplay {
  switch (zone.classification) {
    case 'high':
      return { level: 'red' };
    case 'moderate':
      return { level: 'yellow' };
    case 'low': {
      if (zone.source === 'simulated') {
        return { level: 'gray', note: 'A simulated sample is never shown as lower risk.' };
      }
      if (!zone.reason || zone.reason.trim() === '' || !validDate(zone.updatedAt)) {
        return {
          level: 'gray',
          note: 'Shown as unassessed: a lower-risk classification needs a stated reason and update time.',
        };
      }
      return { level: 'green' };
    }
    default:
      return { level: 'gray' };
  }
}

export const SOURCE_LABEL: Record<ZoneSource, string> = {
  verified: 'Verified record',
  authority: 'Authority-entered',
  simulated: 'SIMULATED demonstration',
};

// -----------------------------------------------------------------------------------------------
// Zone records
// -----------------------------------------------------------------------------------------------

/**
 * Verified and authority-entered zone records. There are none yet: no verified zone boundaries or
 * classifications have been supplied for any beach, so none are invented here.
 */
export const VERIFIED_ZONES: readonly BeachZone[] = [];

/** An illustrative rectangle around an offset from a beach reference point. Not a real boundary. */
function illustrativeBox(beachId: string, dLat: number, dLng: number): ZonePolygon {
  const beach = getBeach(beachId);
  if (!beach) throw new Error(`Unknown beach for demonstration zone: ${beachId}`);
  const lat = beach.lat + dLat;
  const lng = beach.lng + dLng;
  const h = 0.0016;
  const w = 0.0016;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [lng - w, lat - h],
        [lng + w, lat - h],
        [lng + w, lat + h],
        [lng - w, lat + h],
        [lng - w, lat - h],
      ],
    ],
  };
}

const SIM_NOTE = 'Illustrative demonstration overlay. It is not a surveyed boundary or an assessment.';

/**
 * SIMULATED demonstration zones, shown only when demonstration mode is switched on. They exist for
 * the two original monitoring stations only; no demonstration zones are made up for other beaches.
 * No simulated zone is ever classified `low`.
 */
export const SIMULATED_ZONES: readonly BeachZone[] = [
  {
    id: 'sim-zone-rushikonda-1',
    beachId: 'rushikonda',
    name: 'Sample Zone 1 (North Rocks)',
    geometry: illustrativeBox('rushikonda', 0.0022, 0.0028),
    classification: 'high',
    source: 'simulated',
    reason: 'Illustrative sample: rip current indicator demo.',
    advisory: SIM_NOTE,
    active: true,
  },
  {
    id: 'sim-zone-rushikonda-2',
    beachId: 'rushikonda',
    name: 'Sample Zone 2 (Central Bathing)',
    geometry: illustrativeBox('rushikonda', -0.0015, 0.0018),
    classification: 'moderate',
    source: 'simulated',
    reason: 'Illustrative sample: moderate wave activity demo.',
    advisory: SIM_NOTE,
    active: true,
  },
  {
    id: 'sim-zone-rushikonda-3',
    beachId: 'rushikonda',
    name: 'Sample Zone 3 (South Inlet)',
    geometry: illustrativeBox('rushikonda', -0.0042, 0.001),
    classification: 'unknown',
    source: 'simulated',
    reason: 'Illustrative sample: unassessed zone demo. Evidence unknown.',
    advisory: SIM_NOTE,
    active: true,
  },
  {
    id: 'sim-zone-rk-1',
    beachId: 'rk-beach',
    name: 'Sample Zone 1 (Submarine Museum Sector)',
    geometry: illustrativeBox('rk-beach', 0.0025, 0.0022),
    classification: 'moderate',
    source: 'simulated',
    reason: 'Illustrative sample: shoreline swell demo.',
    advisory: SIM_NOTE,
    active: true,
  },
  {
    id: 'sim-zone-rk-2',
    beachId: 'rk-beach',
    name: 'Sample Zone 2 (Aquarium Frontage)',
    geometry: illustrativeBox('rk-beach', -0.003, 0.0019),
    classification: 'unknown',
    source: 'simulated',
    reason: 'Illustrative sample: unassessed zone demo. Evidence unknown.',
    advisory: SIM_NOTE,
    active: true,
  },
];

export interface ZoneQuery {
  /** Include simulated demonstration zones. Off unless demonstration mode is explicitly on. */
  includeSimulated: boolean;
}

/**
 * Valid, active zones for ONE beach. Zones of other beaches are never returned, and simulated
 * zones are returned only on request.
 */
export function getZonesForBeach(beachId: string, query: ZoneQuery): BeachZone[] {
  const pool = query.includeSimulated ? [...VERIFIED_ZONES, ...SIMULATED_ZONES] : [...VERIFIED_ZONES];
  return pool.filter((zone) => zone.beachId === beachId && zone.active && isValidZone(zone));
}

export const NO_ZONE_DATA_MESSAGE = 'No verified safety-zone data available for this beach.';
