import { distanceKm } from './coast.js';
import { polylineLengthKm, pointAtDistance, type BeachShoreline, type Position } from './shoreline.js';

/**
 * Turns OpenStreetMap coastline ways (Overpass `out geom` JSON) into a BeachShoreline. Pure: no I/O.
 * The network fetch lives in scripts/fetch-shorelines.ts so this logic can be tested with fixtures.
 *
 * OpenStreetMap's natural=coastline rule: the way is directed so that LAND is on the left and WATER
 * on the right. That is exactly the BeachShoreline convention (sea on the right of travel), so the
 * direction of the data is kept as it is and the sea side never has to be guessed.
 *
 * Data is (c) OpenStreetMap contributors, ODbL. It is a mapped coastline, not a survey.
 */

export interface OverpassWay {
  type?: string;
  id?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors (ODbL, openstreetmap.org/copyright)';
export const OSM_SUMMARY =
  'Follows the mapped OpenStreetMap coastline near the beach reference point. Community-mapped data, not a survey; the zone band drawn along it is an illustrative width.';

export interface PickOptions {
  /** Reject the coastline if the nearest mapped point is further than this from the reference point. */
  maxDistanceKm?: number;
  /** Half length of the extracted window, km. */
  halfLengthKm?: number;
  /** Reject a result shorter than this, km (stubs and tiny islands are not a beach shoreline). */
  minLengthKm?: number;
}

export interface PickedShoreline {
  points: Position[];
  wayIds: number[];
  /** Distance from the reference point to the nearest point on a mapped coastline segment, km. */
  nearestKm: number;
}

const key = (p: Position) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;

function toLine(way: OverpassWay): Position[] | null {
  if (!way || way.tags?.natural !== 'coastline' || !Array.isArray(way.geometry) || way.geometry.length < 2) return null;
  const line: Position[] = [];
  for (const node of way.geometry) {
    if (typeof node?.lat !== 'number' || typeof node?.lon !== 'number' || !Number.isFinite(node.lat) || !Number.isFinite(node.lon) || Math.abs(node.lat) > 90 || Math.abs(node.lon) > 180) return null;
    line.push([node.lon, node.lat]);
  }
  return line;
}

interface Chain {
  points: Position[];
  wayIds: number[];
}

/** Joins ways that continue each other (end of one equals start of the next), keeping direction. */
export function joinWays(ways: readonly OverpassWay[]): Chain[] {
  const lines = ways
    .map((way) => ({ id: typeof way.id === 'number' ? way.id : -1, line: toLine(way) }))
    .filter((w): w is { id: number; line: Position[] } => w.line !== null);
  const byStart = new Map<string, number>();
  lines.forEach((w, i) => byStart.set(key(w.line[0]), i));
  const hasPredecessor = new Set<number>();
  lines.forEach((w) => {
    const next = byStart.get(key(w.line[w.line.length - 1]));
    if (next !== undefined) hasPredecessor.add(next);
  });

  const used = new Set<number>();
  const chains: Chain[] = [];
  const build = (startIndex: number) => {
    const points: Position[] = [];
    const wayIds: number[] = [];
    let i: number | undefined = startIndex;
    while (i !== undefined && !used.has(i)) {
      used.add(i);
      const { id, line } = lines[i];
      points.push(...(points.length === 0 ? line : line.slice(1)));
      wayIds.push(id);
      i = byStart.get(key(line[line.length - 1]));
    }
    chains.push({ points, wayIds });
  };
  lines.forEach((_, i) => {
    if (!hasPredecessor.has(i)) build(i);
  });
  lines.forEach((_, i) => {
    if (!used.has(i)) build(i); // closed loops (islands) and anything left over
  });
  return chains;
}

function cumulative(points: readonly Position[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i += 1) {
    out.push(out[i - 1] + distanceKm(points[i - 1][1], points[i - 1][0], points[i][1], points[i][0]));
  }
  return out;
}

/** Sub-line between two distances along `points`, with interpolated end points. */
function windowOf(points: readonly Position[], fromKm: number, toKm: number): Position[] {
  const cum = cumulative(points);
  const out: Position[] = [pointAtDistance(points, fromKm)];
  for (let i = 0; i < points.length; i += 1) {
    if (cum[i] > fromKm + 1e-9 && cum[i] < toKm - 1e-9) out.push([points[i][0], points[i][1]]);
  }
  out.push(pointAtDistance(points, toKm));
  return out;
}

/**
 * Picks the coastline nearest the reference point and cuts a window of it. Returns null when no
 * coastline is mapped close enough, so a beach with no defensible coast gets no OSM geometry.
 */
export function pickShorelineFromOverpass(
  ways: readonly OverpassWay[],
  refLat: number,
  refLng: number,
  options: PickOptions = {},
): PickedShoreline | null {
  const maxDistanceKm = options.maxDistanceKm ?? 1.5;
  const halfLengthKm = options.halfLengthKm ?? 0.6;
  const minLengthKm = options.minLengthKm ?? 0.5;

  return diagnoseShorelineCandidates(ways, refLat, refLng, { maxDistanceKm, halfLengthKm, minLengthKm }).picked;
}

export interface CandidateDiagnostic {
  wayIds: number[];
  nearestKm: number;
  windowKm: number;
  reason: 'accepted' | 'too-distant' | 'too-short' | 'degenerate';
}

/** Project onto each segment in a local metric plane, retaining OSM direction. */
export function diagnoseShorelineCandidates(
  ways: readonly OverpassWay[], refLat: number, refLng: number, options: PickOptions = {},
): { picked: PickedShoreline | null; candidates: CandidateDiagnostic[] } {
  const maxDistanceKm = options.maxDistanceKm ?? 1.5;
  const halfLengthKm = options.halfLengthKm ?? 0.6;
  const minLengthKm = options.minLengthKm ?? 0.5;
  const candidates: CandidateDiagnostic[] = [];
  let picked: PickedShoreline | null = null;
  const scale = Math.cos(refLat * Math.PI / 180);
  for (const chain of joinWays(ways)) {
    const cum = cumulative(chain.points);
    let nearestKm = Infinity;
    let cumAt = 0;
    for (let i = 1; i < chain.points.length; i += 1) {
      const a = chain.points[i - 1];
      const b = chain.points[i];
      const ax = (a[0] - refLng) * scale;
      const ay = a[1] - refLat;
      const dx = (b[0] - a[0]) * scale;
      const dy = b[1] - a[1];
      const length2 = dx * dx + dy * dy;
      if (length2 === 0) continue;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2));
      const d = distanceKm(refLat, refLng, a[1] + t * (b[1] - a[1]), a[0] + t * (b[0] - a[0]));
      if (d < nearestKm) {
        nearestKm = d;
        cumAt = cum[i - 1] + t * (cum[i] - cum[i - 1]);
      }
    }
    const total = cum[cum.length - 1];
    const from = Math.max(0, cumAt - halfLengthKm);
    const to = Math.min(total, cumAt + halfLengthKm);
    const points = Number.isFinite(nearestKm) && to > from ? windowOf(chain.points, from, to) : [];
    const windowKm = polylineLengthKm(points);
    const reason = !Number.isFinite(nearestKm) ? 'degenerate' : nearestKm > maxDistanceKm ? 'too-distant' :
      points.length < 2 || windowKm < minLengthKm ? 'too-short' : 'accepted';
    candidates.push({ wayIds: chain.wayIds, nearestKm, windowKm, reason });
    if (reason === 'accepted' && (!picked || nearestKm < picked.nearestKm)) {
      picked = { points, wayIds: chain.wayIds, nearestKm };
    }
  }
  candidates.sort((a, b) => a.nearestKm - b.nearestKm);
  return { picked, candidates };
}

export function overpassQuery(lat: number, lng: number, radiusM = 1500): string {
  return `[out:json][timeout:25];way["natural"="coastline"](around:${Math.round(radiusM)},${lat.toFixed(6)},${lng.toFixed(6)});out geom;`;
}

export function toBeachShoreline(beachId: string, picked: PickedShoreline, retrievedAt: string): BeachShoreline {
  return {
    beachId,
    points: picked.points.map((p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6] as Position),
    source: 'osm-coastline',
    accuracy: 'derived-from-osm',
    summary: OSM_SUMMARY,
    attribution: OSM_ATTRIBUTION,
    retrievedAt,
  };
}

const GENERATED_MARK_START = '// <generated-json>';
const GENERATED_MARK_END = '// </generated-json>';

/** Source text for shared/geo/shorelines.generated.ts. The data sits between markers so it can be read back. */
export function renderGeneratedShorelines(entries: Record<string, BeachShoreline>, missing: readonly string[], generatedAt: string): string {
  return `import type { BeachShoreline } from './shoreline.js';

/**
 * OpenStreetMap-derived shorelines. GENERATED by scripts/fetch-shorelines.ts on ${generatedAt}.
 * Do not edit by hand. Re-run the script to refresh.
 *
 * Data is (c) OpenStreetMap contributors, available under the Open Database Licence (ODbL,
 * https://www.openstreetmap.org/copyright). Keep the attribution. Check whether the licence's
 * share-alike terms apply to how you publish this derived data.
 *
 * Beaches without stored OSM-derived geometry (they keep the illustrative
 * line): ${missing.length === 0 ? 'none' : missing.join(', ')}
 */
export const GENERATED_SHORELINES: Readonly<Record<string, BeachShoreline>> = ${GENERATED_MARK_START}
${JSON.stringify(entries, null, 2)}
${GENERATED_MARK_END}
;
`;
}

export function readGeneratedShorelines(source: string): Record<string, BeachShoreline> {
  const a = source.indexOf(GENERATED_MARK_START);
  const b = source.indexOf(GENERATED_MARK_END);
  if (a < 0 || b < 0) throw new Error('Generated shoreline markers not found');
  const entries: unknown = JSON.parse(source.slice(a + GENERATED_MARK_START.length, b));
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('Invalid generated shoreline collection');
  for (const [id, entry] of Object.entries(entries)) {
    if (!entry || entry.beachId !== id || entry.source !== 'osm-coastline' || entry.accuracy !== 'derived-from-osm' ||
        !Array.isArray(entry.points) || entry.points.length < 2 || !entry.points.every((p: unknown) =>
          Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
          Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) {
      throw new Error(`Invalid stored shoreline: ${id}`);
    }
  }
  return entries as Record<string, BeachShoreline>;
}
