import { diagnoseShorelineCandidates, toBeachShoreline, type OverpassWay } from '../shared/geo/osmShoreline';
import { getMapAnchor } from '../shared/geo/mapAnchors';
import { shorelineSections, usableShoreline, wholeBand, type BeachShoreline } from '../shared/geo/shoreline';

export const OFFLINE_SOURCE = 'https://osmdata.openstreetmap.de/data/coastlines.html';

/** Only the documented WGS84, directed coastline extract format is supported. */
export function parseOfflineExtract(input: unknown): { ways: OverpassWay[]; sha256: string } {
  if (!input || typeof input !== 'object') throw new Error('Invalid offline extract');
  const data = input as { source?: unknown; crs?: unknown; direction?: unknown; sha256?: unknown; elements?: unknown };
  if (data.source !== OFFLINE_SOURCE || data.crs !== 'EPSG:4326' || data.direction !== 'land-left' ||
      typeof data.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(data.sha256) || !Array.isArray(data.elements)) {
    throw new Error('Expected directed WGS84 OSM coastline extract with source and SHA-256');
  }
  const ids = new Set<number>();
  for (const way of data.elements) {
    if (!way || way.type !== 'way' || !Number.isSafeInteger(way.id) || ids.has(way.id) ||
        way.tags?.natural !== 'coastline' || !Array.isArray(way.geometry) || way.geometry.length < 2 ||
        !way.geometry.every((p: { lat?: number; lon?: number } | null) => p && typeof p.lat === 'number' && typeof p.lon === 'number' &&
          Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)) {
      throw new Error('Invalid coastline line or duplicate local line ID');
    }
    ids.add(way.id);
  }
  return { ways: data.elements as OverpassWay[], sha256: data.sha256 };
}

export function proposeOfflineShoreline(beachId: string, extract: ReturnType<typeof parseOfflineExtract>, importedAt: string) {
  const beach = getMapAnchor(beachId);
  if (!beach) throw new Error(`Unknown beach: ${beachId}`);
  // IDs in this extract identify shapefile parts, NOT original OSM way IDs.
  const attempts = [];
  const windows = beachId === 'om-beach' ? [0.6, 0.5, 0.4, 0.3, 0.26] : [0.6];
  const { candidates } = diagnoseShorelineCandidates(extract.ways, beach.lat, beach.lng);
  let record: BeachShoreline | null = null;
  let reason = 'no acceptable candidate';
  for (const halfLengthKm of windows) {
    const { picked } = diagnoseShorelineCandidates(extract.ways, beach.lat, beach.lng, { halfLengthKm });
    if (!picked) { attempts.push({ halfLengthKm, reason: 'no acceptable candidate' }); continue; }
    const proposed = toBeachShoreline(beachId, picked, importedAt);
    proposed.summary += ` Offline OSM coastline extract (${OFFLINE_SOURCE}); input shapefile SHA-256: ${extract.sha256}; imported ${importedAt}; dataset observation date unknown. Requested half-window ${halfLengthKm} km. Visual review required.`;
    if (!usableShoreline(proposed, beachId)) reason = 'candidate outside display locality or invalid';
    else if (shorelineSections(proposed.points).length !== 4 || !wholeBand(proposed.points)) reason = 'candidate cannot form a valid coastal partition';
    else { record = proposed; reason = 'candidate passed computational checks; visual review required'; }
    attempts.push({ halfLengthKm, reason });
    if (record) break;
  }
  return { record, reason, candidates, attempts };
}

/** Preview and rejected candidates never alter data; replacement needs separate permission. */
export function mergeOfflineProposal(entries: Record<string, BeachShoreline>, record: BeachShoreline | null, replace: boolean) {
  if (!record || (!replace && Object.hasOwn(entries, record.beachId))) return entries;
  return { ...entries, [record.beachId]: record };
}
