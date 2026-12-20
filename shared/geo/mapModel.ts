import { beachDisplayMarker, type DisplayMarker } from './displayMarker.js';
import { getBeach } from './beaches.js';
import {
  boundsOfRings,
  getShoreline,
  usableShoreline,
  type Bounds,
  type ShorelineAccuracy,
  type ShorelineLookup,
  type ShorelineSource,
} from './shoreline.js';
import {
  NO_ZONE_DATA_MESSAGE,
  buildLiveIndicatorZone,
  buildSimulatedZones,
  getZonesForBeach,
  isValidZone,
  type BeachZone,
  type LiveIndicatorInput,
} from './zones.js';

/**
 * Decides what the beach map shows for ONE beach. Pure, so the rules can be tested without a browser
 * and the visitor and authority maps cannot drift apart.
 *
 * Zones come from exactly one of these, never a mixture:
 *   mode 'demo' : verified records plus SIMULATED sections A to D. The live indicator is not built.
 *   mode 'live' : verified records plus (when supplied) one beach-wide indicator from a real forecast.
 *                 No simulated zone can appear, and the beach is NOT split into sections, because
 *                 the forecast has no resolution within a beach.
 *
 * A beach without a shoreline (no estimated bearing and no mapped coastline) gets no overlay and
 * no bounds, and says so, instead of borrowing another beach's geometry.
 */

export type MapMode = 'demo' | 'live';

export interface LiveEvidence extends LiveIndicatorInput {
  /** True when a confirmed closure or hazard record (not a model) set the level. */
  authorityEntered: boolean;
}

export interface MapGeometryInfo {
  available: boolean;
  source: ShorelineSource | null;
  accuracy: ShorelineAccuracy | null;
  /** Plain-language note about the outline basis (shown in the legend and details). */
  note: string;
  /** Short form of the note, drawn on the map itself. */
  shortNote: string;
  attribution: string | null;
  /** [[south, west], [north, east]] of the drawn band, or null with no geometry. */
  bounds: Bounds | null;
  /** Approximate display position, independent of marine sampling coordinates. */
  marker: DisplayMarker | null;
}

export interface BeachMapModel {
  beachId: string;
  mode: MapMode;
  zones: BeachZone[];
  geometry: MapGeometryInfo;
  /** Set when only a beach-wide assessment is possible, or when the zones are simulated. */
  limitation: string | null;
  /** Shown when there is nothing to draw. */
  emptyMessage: string | null;
}

export const NO_GEOMETRY_NOTE =
  'No shoreline geometry is available for this beach, so no zone overlay is drawn. The map is centred on the beach reference point only.';

export const LIVE_LIMITATION =
  'Live information is beach-wide. The marine forecast has no detail within a beach, so the beach is not divided into zones and no section is coloured separately.';

export const DEMO_LIMITATION =
  'SIMULATED sections A to D are illustrative demonstration overlays, not surveyed boundaries or real conditions.';

export const NO_GEOMETRY_SHORT_NOTE = 'No zone geometry for this beach';

export function geometryShortNote(source: ShorelineSource, accuracy: ShorelineAccuracy): string {
  return source === 'osm-coastline' && accuracy === 'derived-from-osm'
    ? 'Mapped coastline outlines · not surveyed'
    : 'Illustrative outlines · not surveyed';
}

export function geometryNote(source: ShorelineSource, accuracy: ShorelineAccuracy): string {
  if (source === 'osm-coastline' && accuracy === 'derived-from-osm') {
    return 'Outlines follow mapped OpenStreetMap coastline data. They are not surveyed or authority-approved boundaries.';
  }
  return 'Outlines are illustrative: drawn along an estimated coast line, not surveyed, and may not sit exactly on the real shore.';
}

export function buildBeachMapModel(
  input: { beachId: string; includeSimulated: boolean; live: LiveEvidence | null },
  lookup: ShorelineLookup = getShoreline,
): BeachMapModel {
  const { beachId, includeSimulated } = input;
  const mode: MapMode = includeSimulated ? 'demo' : 'live';
  const beach = getBeach(beachId);
  const candidate = beach ? lookup(beachId) : undefined;
  const shoreline = usableShoreline(candidate,beachId) ? candidate : undefined;

  // Verified records come from the shared zone records. Simulated sections and the live indicator are
  // built from the SAME shoreline lookup, so the map and the tests always use one geometry.
  const recorded = getZonesForBeach(beachId, { includeSimulated: false });
  let zones: BeachZone[] = [...recorded];

  if (mode === 'demo') {
    zones = [...recorded, ...buildSimulatedZones(beachId, () => shoreline).filter((zone) => zone.active && isValidZone(zone))];
  } else if (input.live) {
    const indicator = buildLiveIndicatorZone(beachId, input.live, () => shoreline);
    if (indicator && isValidZone(indicator)) {
      zones.push(
        input.live.authorityEntered
          ? { ...indicator, source: 'authority', sourceName: 'Confirmed closure or hazard record', updatedAt: undefined }
          : indicator,
      );
    }
  }

  const overlayUnavailable = zones.length === 0 && (mode === 'demo' || input.live !== null);
  const emptyMessage = zones.length > 0 ? null : overlayUnavailable
    ? mode === 'demo'
      ? 'Demonstration overlay unavailable: no valid coastal partition could be drawn for this beach.'
      : 'Beach-wide assessment received, but suitable coastal overlay geometry is unavailable. No coloured area is drawn.'
    : NO_ZONE_DATA_MESSAGE;
  const renderedRings = zones.flatMap((z) => z.geometry.type === 'Polygon' ? z.geometry.coordinates : z.geometry.coordinates.flat());
  const geometry: MapGeometryInfo = shoreline
    ? {
        available: true,
        source: shoreline.source,
        accuracy: shoreline.accuracy,
        note: geometryNote(shoreline.source, shoreline.accuracy) + (overlayUnavailable ? ' No suitable overlay could be drawn.' : ''),
        shortNote: overlayUnavailable ? 'Coastal overlay unavailable' : geometryShortNote(shoreline.source, shoreline.accuracy),
        attribution: shoreline.attribution ?? null,
        marker: beachDisplayMarker(beachId, shoreline),
        bounds: boundsOfRings([...renderedRings,shoreline.points]),
      }
    : { available: false, source: null, accuracy: null, note: NO_GEOMETRY_NOTE, shortNote: NO_GEOMETRY_SHORT_NOTE, attribution: null, bounds: null, marker: beachDisplayMarker(beachId) };

  return {
    beachId,
    mode,
    zones,
    geometry,
    limitation:
      mode === 'demo'
        ? DEMO_LIMITATION
        : zones.some((z) => z.source === 'live-model' || z.source === 'authority')
          ? LIVE_LIMITATION
          : null,
    emptyMessage,
  };
}
