import { BEACHES, getBeach } from './beaches.js';
import { getMapAnchor } from './mapAnchors.js';
import { distanceKm, seawardBearing } from './coast.js';
import {
  BAND,
  MAX_DISPLAY_DISTANCE_KM,
  ringIsSimple,
  usableShoreline,
  getShoreline,
  shorelineSections,
  wholeBand,
  type ShorelineAccuracy,
  type ShorelineLookup,
  type ShorelineSource,
} from './shoreline.js';

/**
 * Shared beach-zone model. One record shape feeds both the visitor map and the authority map, so
 * boundaries and classifications are never duplicated in separate components.
 *
 * FOUR KINDS OF ZONE, never mixed in one assessment:
 *   verified / authority : records supplied by an authority (none exist yet)
 *   live-model           : one beach-area indicator computed from a real marine forecast
 *   simulated            : illustrative demonstration overlays, shown only in demonstration mode
 *   (no zone)            : unknown, drawn gray or not drawn at all
 *
 * SAFETY RULES, enforced by `displayLevel` and covered by tests:
 * - Unknown or unassessed stays gray. Missing data is never converted into a safer colour.
 * - Green (`low`) on a non-simulated zone needs a stated reason and an update time; without them it
 *   is shown gray. A low wave reading alone never produces green here.
 * - Simulated zones, including simulated green ones, are always labelled SIMULATED and are never
 *   presented as live information.
 * - Zone geometry that fails validation is dropped, not repaired or guessed.
 * - Every zone records HOW its outline was made (`geometryBasis`). Outlines are cut from a shoreline
 *   line (shared/geo/shoreline.ts) and are illustrative unless that line came from mapped coastline
 *   data; none is a surveyed or authority-approved boundary.
 */

export type ZoneClassification = 'low' | 'moderate' | 'high' | 'unknown';
export type ZoneSource = 'verified' | 'authority' | 'live-model' | 'simulated';
export type ZoneLevel = 'green' | 'yellow' | 'orange' | 'red' | 'gray';

type Position = [number, number]; // [longitude, latitude] as in GeoJSON
export interface ZonePolygon {
  type: 'Polygon';
  coordinates: Position[][];
}
export interface ZoneMultiPolygon {
  type: 'MultiPolygon';
  coordinates: Position[][][];
}

/** How a zone outline was produced. Shown in the zone details so nobody mistakes it for a survey. */
export interface GeometryBasis {
  source: ShorelineSource;
  accuracy: ShorelineAccuracy;
  summary: string;
  attribution?: string;
}

/** Sample readings on a SIMULATED zone. Display only: demonstration colours are not computed from them. */
export interface SampleReadings {
  waveHeightM: number;
  wavePeriodSeconds: number;
  waveDirectionDegrees: number;
}

export interface BeachZone {
  modelCaution?: boolean;
  id: string;
  beachId: string;
  name: string;
  /** Section letter along the shore (A, B, C, D) for sectioned zones. */
  section?: string;
  geometryBasis?: GeometryBasis;
  sampleReadings?: SampleReadings;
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
  green: 'Lower assessed risk',
  yellow: 'Caution',
  orange: 'Elevated risk',
  red: 'High-risk zone',
  gray: 'Unknown / unassessed',
};

export const ZONE_LEVEL_MEANING: Record<ZoneLevel, string> = {
  green:
    'Lower assessed risk with a stated reason and update time. Not a statement that the area is safe, and never inferred from calm waves alone.',
  yellow: 'Provisional caution band. Check the forecast reasons.',
  orange: 'Elevated assessed risk. The reason is shown on the zone.',
  red: 'A verified hazard, authority advisory or clearly labelled demonstration data indicates high risk.',
  gray: 'Unknown, unavailable or unassessed. This is not an indication of safety.',
};

/** Map fill colours. Meaning is also given by the label and legend, never by colour alone. */
export const ZONE_LEVEL_COLOR: Record<ZoneLevel, string> = {
  green: '#059669',
  yellow: '#f9c74f',
  orange: '#ea7b12',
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
  return first[0] === last[0] && first[1] === last[1] && ringIsSimple(ring as Position[]);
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
      if (!validRing(ring)) return 'ring must be simple, closed and have at least 4 valid [longitude, latitude] points';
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
      if (zone.source==='live-model' && zone.modelCaution) return {level:'yellow'};
      return { level: 'orange' };
    case 'low': {
      if (zone.source === 'simulated') {
        return { level: 'green', note: 'SIMULATED sample. It is not a real assessment and says nothing about actual safety.' };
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
  'live-model': 'Live model indicator',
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

const SIM_NOTE = 'Illustrative demonstration overlay. It is not a surveyed boundary or an assessment.';

type SimPlan = {
  classification: ZoneClassification;
  /** Short name used in lists and on the map. */
  short: string;
  reason: string;
  sample?: { waveHeightM: number; wavePeriodSeconds: number };
};

/** The four demonstration classifications. Order is rotated per beach so maps do not look cloned. */
const SIM_PLANS: readonly SimPlan[] = [
  { classification: 'low', short: 'sample: lower risk', reason: 'Illustrative sample: lower-risk zone demo.', sample: { waveHeightM: 0.6, wavePeriodSeconds: 6 } },
  { classification: 'moderate', short: 'sample: caution', reason: 'Illustrative sample: moderate wave activity demo.', sample: { waveHeightM: 1.4, wavePeriodSeconds: 8 } },
  { classification: 'high', short: 'sample: high risk', reason: 'Illustrative sample: rip current indicator demo.', sample: { waveHeightM: 2.2, wavePeriodSeconds: 9 } },
  { classification: 'unknown', short: 'sample: unassessed', reason: 'Illustrative sample: unassessed zone demo. Evidence unknown.' },
];

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

function basisOf(shoreline: { source: ShorelineSource; accuracy: ShorelineAccuracy; summary: string; attribution?: string }): GeometryBasis {
  const basis: GeometryBasis = { source: shoreline.source, accuracy: shoreline.accuracy, summary: shoreline.summary };
  if (shoreline.attribution) basis.attribution = shoreline.attribution;
  return basis;
}

/**
 * Four contiguous, elongated demonstration sections (A to D) cut from the beach's shoreline line, so
 * they run along the coast like the sections of a beach-safety map. A beach with no shoreline (no
 * bearing and no mapped coastline) gets none: nothing is positioned by guesswork. Their outlines are
 * illustrative unless the shoreline came from mapped coastline data, and are never surveyed.
 */
export function buildSimulatedZones(beachId: string, lookup: ShorelineLookup = getShoreline): BeachZone[] {
  const beach = getMapAnchor(beachId);
  const shoreline = lookup(beachId);
  if (!beach || !usableShoreline(shoreline, beachId)) return [];
  const rotation = hashId(beachId) % SIM_PLANS.length;
  const bearing = seawardBearing(beachId);
  const sections = shorelineSections(shoreline.points);
  if (sections.some(section => section.ring.some(([lng,lat]) => distanceKm(beach.lat,beach.lng,lat,lng) > MAX_DISPLAY_DISTANCE_KM))) return [];
  return sections.map((section, index) => {
    const plan = SIM_PLANS[(index + rotation) % SIM_PLANS.length];
    const zone: BeachZone = {
      id: `sim-zone-${beachId}-${index + 1}`,
      beachId,
      name: `Zone ${section.letter} · ${plan.short}`,
      section: section.letter,
      geometry: { type: 'Polygon', coordinates: [section.ring] },
      geometryBasis: basisOf(shoreline),
      classification: plan.classification,
      source: 'simulated',
      reason: plan.reason,
      advisory: SIM_NOTE,
      active: true,
    };
    if (plan.sample) {
      zone.sampleReadings = {
        waveHeightM: plan.sample.waveHeightM,
        wavePeriodSeconds: plan.sample.wavePeriodSeconds,
        waveDirectionDegrees: bearing === undefined ? 0 : Math.round(bearing / 5) * 5,
      };
    }
    return zone;
  });
}

/**
 * SIMULATED demonstration zones for every registered beach, shown only when demonstration mode is
 * switched on. They show green, orange, red and gray together so the map can be demonstrated, and
 * they say nothing about real conditions.
 */
export const SIMULATED_ZONES: readonly BeachZone[] = BEACHES.flatMap((beach) => buildSimulatedZones(beach.id));

export interface LiveIndicatorInput {
  level: 'red' | 'yellow' | 'orange' | 'green' | 'gray';
  reasons: readonly string[];
  /** ISO time the underlying forecast is valid for. */
  modelTime: string | null;
}

/**
 * One beach-wide indicator zone computed from a real marine forecast. It is drawn as a single band
 * along the whole shoreline, NOT as separate sections, because the forecast has no spatial
 * resolution within a beach. Returns null when the beach has no shoreline, so nothing is placed by
 * guesswork. Approximate-only or invalid geometry never receives a live polygon. A gray input stays gray.
 */
export function buildLiveIndicatorZone(
  beachId: string,
  input: LiveIndicatorInput,
  lookup: ShorelineLookup = getShoreline,
): BeachZone | null {
  const beach = getMapAnchor(beachId);
  const shoreline = lookup(beachId);
  // An estimated bearing is not an adequate basis for a coloured live map polygon.
  if (!beach || !usableShoreline(shoreline, beachId) || shoreline.source !== 'osm-coastline') return null;
  const ring = wholeBand(shoreline.points, BAND);
  if (!ring || ring.some(([lng,lat]) => distanceKm(beach.lat,beach.lng,lat,lng) > MAX_DISPLAY_DISTANCE_KM)) return null;
  const classification: ZoneClassification =
    input.level === 'red' ? 'high' : (input.level === 'orange'||input.level==='yellow') ? 'moderate' : input.level === 'green' ? 'low' : 'unknown';
  return {
    modelCaution: input.level==='yellow',
    id: `live-model-${beachId}`,
    beachId,
    name: 'Beach-wide sea-state indicator',
    geometry: { type: 'Polygon', coordinates: [ring] },
    geometryBasis: basisOf(shoreline),
    classification,
    source: 'live-model',
    reason: input.reasons.join(' '),
    advisory:
      'Computed from a modelled marine forecast for the surrounding sea area. It covers the whole beach, is not a surveyed zone, cannot see rip currents or local hazards, and is not a safety assessment. The forecast has no detail within a beach, so the beach is not divided into sections here.',
    sourceName: 'Open-Meteo Marine (modelled forecast)',
    updatedAt: input.modelTime ?? undefined,
    active: true,
  };
}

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
