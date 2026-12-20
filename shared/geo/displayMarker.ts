import { getMapAnchor } from './mapAnchors.js';
import type { BeachShoreline } from './shoreline.js';

export interface DisplayMarker {
  lat: number;
  lng: number;
  basis: 'mapped-coastline' | 'map-reference';
}

/** Display only. Project onto each segment in a local longitude-scaled plane.
 * The caller supplies the same validated shoreline used for the map geometry. */
export function beachDisplayMarker(beachId: string, shoreline?: BeachShoreline): DisplayMarker | null {
  const anchor = getMapAnchor(beachId);
  if (!anchor) return null;
  const fallback: DisplayMarker = { ...anchor, basis: 'map-reference' };
  if (shoreline?.beachId !== beachId || shoreline.source !== 'osm-coastline' ||
      shoreline.accuracy !== 'derived-from-osm') return fallback;

  const scale = Math.cos(anchor.lat * Math.PI / 180);
  let best = Infinity;
  let marker = fallback;
  for (let i = 1; i < shoreline.points.length; i++) {
    const [lng1, lat1] = shoreline.points[i - 1];
    const [lng2, lat2] = shoreline.points[i];
    const x = (lng1 - anchor.lng) * scale;
    const y = lat1 - anchor.lat;
    const dx = (lng2 - lng1) * scale;
    const dy = lat2 - lat1;
    const lengthSquared = dx * dx + dy * dy;
    if (!Number.isFinite(lengthSquared) || lengthSquared === 0) continue;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared));
    const distanceSquared = (x + t * dx) ** 2 + (y + t * dy) ** 2;
    if (distanceSquared < best) {
      best = distanceSquared;
      marker = { lat: lat1 + t * (lat2 - lat1), lng: lng1 + t * (lng2 - lng1), basis: 'mapped-coastline' };
    }
  }
  return marker;
}
