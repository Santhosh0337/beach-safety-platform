import { BEACHES } from './beaches.js';

/**
 * Coast geometry helpers shared by the marine grid-point selection (server) and the demonstration
 * zones (map). Pure functions, no I/O.
 *
 * SEAWARD BEARING: the compass direction (degrees clockwise from north) that points from the beach
 * out to open water. It is a coarse, per-beach estimate of how the local coast faces, written by
 * hand from general knowledge of the coastline, NOT surveyed or derived from coastline data. It is
 * used only to (a) place offshore probe points, (b) reject a model grid point that lies on the
 * landward side, and (c) set the direction of the illustrative shoreline line in shared/geo/shoreline.ts. Verify against a coastline
 * dataset before any operational use. A beach without an entry gets no offshore probes and no
 * demonstration zones: nothing is guessed.
 */
export const SEAWARD_BEARING_DEG: Readonly<Record<string, number>> = {
  // Andhra Pradesh (east coast, faces east)
  rushikonda: 75,
  'rk-beach': 95,
  yarada: 100,
  suryalanka: 105,
  // Tamil Nadu
  'marina-chennai': 90,
  'elliots-chennai': 90,
  mahabalipuram: 95,
  covelong: 95,
  kanyakumari: 170,
  // Kerala (west coast, faces west-south-west)
  'kovalam-kerala': 240,
  varkala: 260,
  cherai: 265,
  alappuzha: 260,
  bekal: 265,
  // Goa
  baga: 270,
  calangute: 270,
  anjuna: 270,
  palolem: 255,
  colva: 260,
  // Maharashtra
  juhu: 260,
  'girgaon-chowpatty': 260,
  alibaug: 260,
  ganpatipule: 265,
  tarkarli: 265,
  // Karnataka
  gokarna: 270,
  'om-beach': 250,
  murudeshwar: 270,
  panambur: 265,
  // Odisha
  puri: 155,
  chandrabhaga: 120,
  gopalpur: 125,
  // West Bengal (northern Bay of Bengal, faces south)
  digha: 165,
  bakkhali: 175,
  // Gujarat
  mandvi: 200,
  somnath: 200,
  dwarka: 270,
  // Union Territories
  radhanagar: 270,
  'corbyns-cove': 110,
  'puducherry-promenade': 95,
  kadmat: 270,
};

export function seawardBearing(beachId: string): number | undefined {
  return Object.prototype.hasOwnProperty.call(SEAWARD_BEARING_DEG, beachId) ? SEAWARD_BEARING_DEG[beachId] : undefined;
}

const EARTH_RADIUS_KM = 6371;
const toRad = (degrees: number) => (degrees * Math.PI) / 180;
const toDeg = (radians: number) => (radians * 180) / Math.PI;

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial compass bearing from point 1 to point 2, 0 to 360. */
export function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Smallest absolute difference between two compass bearings, 0 to 180. */
export function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return d;
}

export function destinationPoint(lat: number, lng: number, bearing: number, km: number): { latitude: number; longitude: number } {
  const delta = km / EARTH_RADIUS_KM;
  const theta = toRad(bearing);
  const phi1 = toRad(lat);
  const lambda1 = toRad(lng);
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta));
  const lambda2 =
    lambda1 + Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi1), Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2));
  return { latitude: toDeg(phi2), longitude: ((toDeg(lambda2) + 540) % 360) - 180 };
}

/**
 * A closed GeoJSON ring (lng, lat) for a rectangle centred `seawardKm` out from the beach point.
 * `alongKm` shifts the centre along the shore, `halfAlongKm` and `halfAcrossKm` are the half-sizes
 * parallel and perpendicular to the shore.
 */
export function shoreRectangle(
  lat: number,
  lng: number,
  bearing: number,
  opts: { alongKm: number; seawardKm: number; halfAlongKm: number; halfAcrossKm: number },
): [number, number][][] {
  const shore = (bearing + 90) % 360;
  const along = destinationPoint(lat, lng, shore, opts.alongKm);
  const centre = destinationPoint(along.latitude, along.longitude, bearing, opts.seawardKm);
  const corner = (a: number, c: number) => {
    const p = destinationPoint(centre.latitude, centre.longitude, shore, a);
    const q = destinationPoint(p.latitude, p.longitude, bearing, c);
    return [q.longitude, q.latitude] as [number, number];
  };
  const ring = [
    corner(-opts.halfAlongKm, -opts.halfAcrossKm),
    corner(opts.halfAlongKm, -opts.halfAcrossKm),
    corner(opts.halfAlongKm, opts.halfAcrossKm),
    corner(-opts.halfAlongKm, opts.halfAcrossKm),
  ];
  return [[...ring, ring[0]]];
}

/** Every registered beach with its seaward bearing, for coverage checks and tests. */
export function beachesMissingBearing(): string[] {
  return BEACHES.filter((beach) => seawardBearing(beach.id) === undefined).map((beach) => beach.id);
}
