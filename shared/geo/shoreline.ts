import { getMapAnchor } from './mapAnchors.js';
import { bearingDeg, destinationPoint, distanceKm, seawardBearing } from './coast.js';
import { GENERATED_SHORELINES } from './shorelines.generated.js';

/**
 * Shoreline geometry for the zone map. Pure functions, no I/O.
 *
 * A shoreline is an ordered polyline [longitude, latitude] along one beach. CONVENTION: travelling
 * along the points in order, the sea is on the RIGHT-hand side (this matches OpenStreetMap's
 * natural=coastline rule: land on the left, water on the right). Zone sections are cut from this line
 * and offset to the seaward (right) and landward (left) side, so every section follows the coast.
 *
 * WHERE A SHORELINE COMES FROM, and how far it can be trusted:
 *   osm-coastline       : taken from OpenStreetMap coastline data by `npx tsx scripts/fetch-shorelines.ts`
 *                         (ODbL, attribution required). Follows the mapped coast but is community
 *                         data, not a survey, and the beach/surf-zone band drawn from it is still an
 *                         illustrative width.
 *   approximate-bearing : a short straight line through the beach's registry reference point,
 *                         perpendicular to a hand-estimated seaward bearing. ILLUSTRATIVE ONLY. The
 *                         reference point can be several hundred metres from the real waterline, so
 *                         overlays drawn from it may not sit exactly on the beach.
 * Nothing here is a surveyed or authority-approved boundary, and the UI must say so.
 */

export type ShorelineSource = 'osm-coastline' | 'approximate-bearing';
export type ShorelineAccuracy = 'derived-from-osm' | 'illustrative';
export type Position = [number, number]; // [longitude, latitude]

export interface BeachShoreline {
  beachId: string;
  /** Ordered along the shore with the sea on the right-hand side. */
  points: Position[];
  source: ShorelineSource;
  accuracy: ShorelineAccuracy;
  /** One plain-language sentence about the basis of this geometry. */
  summary: string;
  /** Required for OpenStreetMap-derived data. */
  attribution?: string;
  retrievedAt?: string;
}

/** Width of the drawn band either side of the shoreline, in metres. Illustrative, not surveyed. */
export const BAND = { landwardM: 40, seawardM: 110 } as const;
/** Half the length of an approximate shoreline, in km (so 1.0 km in total). */
export const APPROX_HALF_LENGTH_KM = 0.5;
export const APPROX_STEP_KM = 0.1;
export const SECTION_COUNT = 4;
export const SECTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export const APPROXIMATE_SHORELINE_SUMMARY =
  'Illustrative: a straight reference line through the beach reference point, perpendicular to an estimated seaward direction. It is not a surveyed coastline and may not sit exactly on the real shore.';

const toKm = (m: number) => m / 1000;

/** Straight, illustrative shoreline through the registry point, or undefined when no bearing is known. */
export function approximateShoreline(beachId: string): BeachShoreline | undefined {
  const beach = getMapAnchor(beachId);
  const seaward = seawardBearing(beachId);
  if (!beach || seaward === undefined) return undefined;
  // Heading along the shore such that the sea (seaward bearing) is on the right-hand side.
  const heading = (seaward + 270) % 360;
  const start = destinationPoint(beach.lat, beach.lng, (heading + 180) % 360, APPROX_HALF_LENGTH_KM);
  const steps = Math.round((APPROX_HALF_LENGTH_KM * 2) / APPROX_STEP_KM);
  const points: Position[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const p = destinationPoint(start.latitude, start.longitude, heading, i * APPROX_STEP_KM);
    points.push([p.longitude, p.latitude]);
  }
  return { beachId, points, source: 'approximate-bearing', accuracy: 'illustrative', summary: APPROXIMATE_SHORELINE_SUMMARY };
}

export type ShorelineLookup = (beachId: string) => BeachShoreline | undefined;

/** Locality guard for generated display geometry, not verification of beach identity. */
export const MAX_DISPLAY_DISTANCE_KM = 1.5;

export function usableShoreline(candidate: BeachShoreline | undefined, beachId: string): candidate is BeachShoreline {
  const beach = getMapAnchor(beachId);
  return (
    !!beach && candidate !== undefined && candidate.beachId === beachId &&
    Array.isArray(candidate.points) && candidate.points.length >= 2 &&
    candidate.points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
      Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 && distanceKm(beach.lat, beach.lng, p[1], p[0]) <= MAX_DISPLAY_DISTANCE_KM) &&
    polylineLengthKm(candidate.points) > 0 &&
    ((candidate.source === 'osm-coastline' && candidate.accuracy === 'derived-from-osm') ||
     (candidate.source === 'approximate-bearing' && candidate.accuracy === 'illustrative'))
  );
}

/** Resolve against an explicit registry so tests need not depend on downloaded data. An invalid
 * stored mapped coastline is rejected; it is never replaced by a synthetic straight line. */
export function resolveShoreline(beachId: string, records: Readonly<Record<string, BeachShoreline>>): BeachShoreline | undefined {
  if (Object.prototype.hasOwnProperty.call(records, beachId)) {
    const mapped = records[beachId];
    return usableShoreline(mapped, beachId) ? mapped : undefined;
  }
  return approximateShoreline(beachId);
}

export const getShoreline: ShorelineLookup = (beachId) => resolveShoreline(beachId, GENERATED_SHORELINES);

// ---------------------------------------------------------------------------------------------
// Polyline helpers
// ---------------------------------------------------------------------------------------------

export function polylineLengthKm(points: readonly Position[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distanceKm(points[i - 1][1], points[i - 1][0], points[i][1], points[i][0]);
  }
  return total;
}

/** Point `km` along the polyline, interpolated linearly in longitude/latitude. */
export function pointAtDistance(points: readonly Position[], km: number): Position {
  if (km <= 0) return [points[0][0], points[0][1]];
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const seg = distanceKm(points[i - 1][1], points[i - 1][0], points[i][1], points[i][0]);
    if (walked + seg >= km && seg > 0) {
      const t = (km - walked) / seg;
      return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t];
    }
    walked += seg;
  }
  const last = points[points.length - 1];
  return [last[0], last[1]];
}

/**
 * Inserts a vertex at each cut distance (km, strictly between 0 and the line length, ascending) and
 * returns the new line plus the vertex index of every cut. A cut that falls on an existing vertex
 * reuses it, so no zero-length segments are created.
 */
function insertVertices(points: readonly Position[], cutsKm: readonly number[]): { line: Position[]; indexes: number[] } {
  const EPS = 1e-9;
  const line: Position[] = [[points[0][0], points[0][1]]];
  const indexes: number[] = [];
  let walked = 0;
  let c = 0;
  for (let i = 1; i < points.length; i += 1) {
    const seg = distanceKm(points[i - 1][1], points[i - 1][0], points[i][1], points[i][0]);
    while (c < cutsKm.length && cutsKm[c] < walked + seg - EPS) {
      if (cutsKm[c] > walked + EPS) {
        const t = (cutsKm[c] - walked) / seg;
        line.push([points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t]);
      }
      indexes.push(line.length - 1);
      c += 1;
    }
    line.push([points[i][0], points[i][1]]);
    while (c < cutsKm.length && Math.abs(cutsKm[c] - (walked + seg)) <= EPS) {
      indexes.push(line.length - 1);
      c += 1;
    }
    walked += seg;
  }
  return { line, indexes };
}

/** Compass heading of the shoreline at vertex `i`, using the mean of the adjoining segment directions. */
function headingAt(line: readonly Position[], i: number): number {
  const seg = (a: number, b: number) => bearingDeg(line[a][1], line[a][0], line[b][1], line[b][0]);
  const rad = (d: number) => (d * Math.PI) / 180;
  if (i === 0) return seg(0, 1);
  if (i === line.length - 1) return seg(i - 1, i);
  const a = seg(i - 1, i);
  const b = seg(i, i + 1);
  const x = Math.cos(rad(a)) + Math.cos(rad(b));
  const y = Math.sin(rad(a)) + Math.sin(rad(b));
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return a;
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function offsetPoint(line: readonly Position[], i: number, side: 'sea' | 'land', metres: number): Position {
  const heading = headingAt(line, i);
  const bearing = (heading + (side === 'sea' ? 90 : 270)) % 360;
  const p = destinationPoint(line[i][1], line[i][0], bearing, toKm(metres));
  return [p.longitude, p.latitude];
}

// ---------------------------------------------------------------------------------------------
// Ring checks
// ---------------------------------------------------------------------------------------------

function orient(a: Position, b: Position, c: Position): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsCross(p1: Position, p2: Position, p3: Position, p4: Position): boolean {
  const d1 = orient(p3, p4, p1);
  const d2 = orient(p3, p4, p2);
  const d3 = orient(p1, p2, p3);
  const d4 = orient(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

const samePoint = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1];

function onSegment(a: Position, b: Position, p: Position): boolean {
  return Math.abs(orient(a,b,p)) <= 1e-15 &&
    p[0] >= Math.min(a[0],b[0]) && p[0] <= Math.max(a[0],b[0]) &&
    p[1] >= Math.min(a[1],b[1]) && p[1] <= Math.max(a[1],b[1]);
}

function segmentsIntersect(a: Position,b: Position,c: Position,d: Position): boolean {
  return segmentsCross(a,b,c,d) || onSegment(a,b,c) || onSegment(a,b,d) || onSegment(c,d,a) || onSegment(c,d,b);
}

/** True when a closed ring has no crossing edges. Adjacent edges that merely touch are fine. */
export function ringIsSimple(ring: readonly Position[]): boolean {
  const n = ring.length - 1; // last point repeats the first
  if (n < 3 || ring[0][0] !== ring[n][0] || ring[0][1] !== ring[n][1]) return false;
  if (!ring.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))) return false;
  let area = 0;
  for (let i = 0; i < n; i += 1) {
    if (ring[i][0] === ring[i+1][0] && ring[i][1] === ring[i+1][1]) return false;
    area += orient(ring[0], ring[i], ring[i+1]);
  }
  if (Math.abs(area) < 1e-15) return false;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) return false;
    }
  }
  return true;
}

export function pointInRing(point: Position, ring: readonly Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Area-weighted centre of a closed ring, so labels sit in the middle of a zone whatever its vertex spacing. */
export function ringCentre(ring: readonly Position[]): Position {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(area) < 1e-18) {
    const pts = ring.slice(0, -1);
    return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  }
  return [cx / (3 * area), cy / (3 * area)];
}

export type Bounds = [[number, number], [number, number]]; // [[south, west], [north, east]]

export function boundsOfRings(rings: readonly (readonly Position[])[]): Bounds | null {
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const ring of rings) {
    for (const [lng, lat] of ring) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  return Number.isFinite(south) ? [[south, west], [north, east]] : null;
}

// ---------------------------------------------------------------------------------------------
// Bands and sections
// ---------------------------------------------------------------------------------------------

export interface ShorelineSection {
  letter: string;
  /** Closed ring [lng, lat], elongated along the shore. Adjacent sections share an exact edge. */
  ring: Position[];
  /** Length of this section of shore, km. */
  lengthKm: number;
}

function ringFrom(sea: readonly Position[], land: readonly Position[], from: number, to: number): Position[] {
  const ring: Position[] = [];
  for (let i = from; i <= to; i += 1) ring.push(sea[i]);
  for (let i = to; i >= from; i -= 1) ring.push(land[i]);
  ring.push(ring[0]);
  return ring;
}

/**
 * Cuts the shoreline into `count` contiguous sections of equal length and returns one elongated band
 * per section, lettered A, B, C... in shore order. Offsets are computed once on the whole line, so
 * neighbouring sections share an identical boundary edge and never overlap or leave gaps. A section
 * whose ring would cross itself is dropped.
 */
function rawSections(
  points: readonly Position[],
  count: number = SECTION_COUNT,
  band: { landwardM: number; seawardM: number } = BAND,
): ShorelineSection[] {
  if (points.length < 2 || count < 1 || count > SECTION_LETTERS.length) return [];
  const total = polylineLengthKm(points);
  if (!(total > 0)) return [];
  const cuts = Array.from({ length: count + 1 }, (_, k) => (total * k) / count);
  const { line, indexes } = insertVertices(points, cuts.slice(1, -1));
  const bounds = [0, ...indexes, line.length - 1];
  const sea = line.map((_, i) => offsetPoint(line, i, 'sea', band.seawardM));
  const land = line.map((_, i) => offsetPoint(line, i, 'land', band.landwardM));
  const sections: ShorelineSection[] = [];
  for (let k = 0; k < count; k += 1) {
    const from = bounds[k];
    const to = bounds[k + 1];
    if (to <= from) continue;
    const ring = ringFrom(sea, land, from, to);
    if (!ringIsSimple(ring)) continue;
    sections.push({ letter: SECTION_LETTERS[k], ring, lengthKm: polylineLengthKm(line.slice(from, to + 1)) });
  }
  return sections;
}

/** Remove only sub-metre duplicates and bounded deviations from the mapped line. */
function simplifyLine(points: readonly Position[], toleranceM: number): Position[] {
  const clean = points.filter((p, i) => i === 0 || distanceKm(points[i - 1][1], points[i - 1][0], p[1], p[0]) > 0.0001);
  if (clean.length < 3 || toleranceM === 0) return clean;
  const latScale = 111195;
  const lngScale = latScale * Math.cos(clean[0][1] * Math.PI / 180);
  function simplify(start: number, end: number): Position[] {
    const a = clean[start], b = clean[end];
    const dx = (b[0] - a[0]) * lngScale, dy = (b[1] - a[1]) * latScale;
    let max = 0, split = start;
    for (let i = start + 1; i < end; i += 1) {
      const x = (clean[i][0] - a[0]) * lngScale, y = (clean[i][1] - a[1]) * latScale;
      const t = dx * dx + dy * dy > 0 ? Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy))) : 0;
      const d = Math.hypot(x - t * dx, y - t * dy);
      if (d > max) { max = d; split = i; }
    }
    return max > toleranceM ? [...simplify(start, split).slice(0, -1), ...simplify(split, end)] : [a, b];
  }
  return simplify(0, clean.length - 1);
}

/** Build offset edges in a local metric plane, then cut all three lines at the same fractions.
 * Cutting after offsetting avoids a small extra vertex changing the heading at a section boundary.
 * At a bend, use the intersection of parallel offsets (a miter), rejecting sharp spikes.
 */
function metricSections(points: readonly Position[], count: number, band: { landwardM: number; seawardM: number }): ShorelineSection[] {
  const origin = points[0];
  const sy = 111195, sx = sy * Math.cos(origin[1] * Math.PI / 180);
  if (sx < 1) return [];
  const xy = points.map(([x,y]): Position => [(x-origin[0])*sx, (y-origin[1])*sy]);
  const toGeo = ([x,y]: Position): Position => [origin[0]+x/sx, origin[1]+y/sy];
  const directions: Position[] = [];
  const lengths = [0];
  for (let i=1; i<xy.length; i+=1) {
    const dx=xy[i][0]-xy[i-1][0], dy=xy[i][1]-xy[i-1][1], len=Math.hypot(dx,dy);
    if (len < 0.01) return [];
    directions.push([dx/len,dy/len]);
    lengths.push(lengths[i-1]+len);
  }
  const sea: Position[] = [], land: Position[] = [];
  for (let i=0; i<xy.length; i+=1) {
    const a=directions[Math.max(0,i-1)], b=directions[Math.min(i,directions.length-1)];
    const dot=a[0]*b[0]+a[1]*b[1];
    // Do not repair a reversal or create a miter longer than twice the nominal width.
    if (dot < -0.5) return [];
    const nx=(a[1]+b[1])/(1+dot), ny=-(a[0]+b[0])/(1+dot);
    sea.push([xy[i][0]+nx*band.seawardM,xy[i][1]+ny*band.seawardM]);
    land.push([xy[i][0]-nx*band.landwardM,xy[i][1]-ny*band.landwardM]);
  }
  const total=lengths[lengths.length-1];
  // An offset edge must not run backwards along its source segment.
  for (let i=0;i<directions.length;i+=1) {
    const [dx,dy]=directions[i];
    if ([sea,land].some(edge => (edge[i+1][0]-edge[i][0])*dx+(edge[i+1][1]-edge[i][1])*dy <= 0)) return [];
  }
  function at(edge: Position[], distance: number): Position {
    if (distance <= 0) return edge[0];
    if (distance >= total) return edge[edge.length-1];
    const i=lengths.findIndex(x=>x>=distance);
    const t=(distance-lengths[i-1])/(lengths[i]-lengths[i-1]);
    return [edge[i-1][0]+(edge[i][0]-edge[i-1][0])*t,edge[i-1][1]+(edge[i][1]-edge[i-1][1])*t];
  }
  function span(edge: Position[], from: number, to: number): Position[] {
    return [at(edge,from),...edge.filter((_,i)=>lengths[i]>from+1e-7&&lengths[i]<to-1e-7),at(edge,to)].map(toGeo);
  }
  const result: ShorelineSection[]=[];
  for (let k=0;k<count;k+=1) {
    const from=total*k/count, to=total*(k+1)/count;
    const right=span(sea,from,to), left=span(land,from,to);
    result.push({letter:SECTION_LETTERS[k],ring:ringFrom(right,left,0,right.length-1),lengthKm:(to-from)/1000});
  }
  return result;
}

function partitionBoundary(sections: readonly ShorelineSection[]): Position[] {
  const sea: Position[] = [], land: Position[] = [];
  for (const [i, section] of sections.entries()) {
    const n = (section.ring.length - 1) / 2;
    const right = section.ring.slice(0, n), left = section.ring.slice(n, -1).reverse();
    sea.push(...right.slice(i ? 1 : 0));
    land.push(...left.slice(i ? 1 : 0));
  }
  return ringFrom(sea, land, 0, sea.length - 1);
}

function validPartition(sections: readonly ShorelineSection[], line: readonly Position[], count: number): boolean {
  if (sections.length !== count || sections.some(section => !ringIsSimple(section.ring))) return false;
  const outer = partitionBoundary(sections);
  if (!ringIsSimple(outer)) return false;
  const cuts = sections.slice(1).map(({ring}) => [ring[0],ring[ring.length-2]] as const);
  if (cuts.some(([a,b], i) => cuts.slice(i + 1).some(([c,d]) => segmentsCross(a,b,c,d)) || outer.slice(0,-1).some((p,j) => segmentsCross(a,b,p,outer[j+1])))) return false;
  const total=polylineLengthKm(line);
  // Every internal cut must enter the interior; shared endpoints are the only allowed contact.
  if (cuts.some(([a,b]) => !pointInRing([(a[0]+b[0])/2,(a[1]+b[1])/2],outer) ||
    outer.slice(0,-1).some((p,j) => {
      const q=outer[j+1];
      return ![p,q].some(v=>samePoint(v,a)||samePoint(v,b)) && segmentsIntersect(a,b,p,q);
    }))) return false;
  return sections.every((section,i) => pointInRing(pointAtDistance(line,total*(i+0.5)/count),section.ring));
}

/** Keep an already-valid full-width partition. Otherwise use metric offset joins and bounded
 * simplification/narrowing. No artificial replacement line is used. If the corridor cannot be
 * partitioned safely, return nothing rather than a misleading incomplete band. */
function buildCorridor(points: readonly Position[], count: number, band: { landwardM: number; seawardM: number }): ShorelineSection[] {
  if (!Number.isInteger(count) || count < 1 || count > SECTION_LETTERS.length || points.length < 2 ||
      !points.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) ||
      !Number.isFinite(band.landwardM) || !Number.isFinite(band.seawardM) || band.landwardM <= 0 || band.seawardM <= 0) return [];
  const original = simplifyLine(points,0);
  if (original.length < 2 || polylineLengthKm(original) <= 0) return [];
  const old = rawSections(original,count,band);
  if (validPartition(old,original,count)) return old;
  for (const scale of [1, 0.75, 0.5, 0.25, 0.125]) {
    for (const tolerance of [0, 1, 3, 8, 15]) {
      const line = simplifyLine(original, tolerance);
      if (line.length < 2 || polylineLengthKm(line) <= 0) continue;
      const width = { landwardM: band.landwardM * scale, seawardM: band.seawardM * scale };
      const sections = metricSections(line, count, width);
      if (validPartition(sections,line,count)) return sections;
      // On difficult curves a fixed-width bisector band can be valid where a miter is too long.
      const bisector = rawSections(line,count,width);
      if (validPartition(bisector,line,count)) return bisector;
    }
  }
  return [];
}

export function shorelineSections(points: readonly Position[], count: number = SECTION_COUNT, band: { landwardM: number; seawardM: number } = BAND): ShorelineSection[] {
  return buildCorridor(points, count, band);
}

export function wholeBand(points: readonly Position[], band: { landwardM: number; seawardM: number } = BAND): Position[] | null {
  const sections = buildCorridor(points, SECTION_COUNT, band);
  return sections.length === SECTION_COUNT ? partitionBoundary(sections) : null;
}

/** Bounds of the drawn band for a shoreline, used to fit the map to the beach. */
export function shorelineBounds(points: readonly Position[], band: { landwardM: number; seawardM: number } = BAND): Bounds | null {
  const ring = wholeBand(points, band);
  return ring ? boundsOfRings([ring]) : boundsOfRings([points as Position[]]);
}
