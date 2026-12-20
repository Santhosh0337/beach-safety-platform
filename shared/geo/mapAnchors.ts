import { getBeach } from './beaches.js';

/** Approximate map references only; never used as marine forecast coordinates. */
const overrides: Readonly<Record<string, { lat: number; lng: number }>> = {
  // CPCB monitoring location, NGT OA 693/2023, station 5686.
  suryalanka: { lat: 15.83811, lng: 80.51010 },
  // OSM beach feature 622201700, https://mapcarta.com/W622201700
  tarkarli: { lat: 16.01473, lng: 73.48919 },
  // OSM beach feature 277014051, https://mapcarta.com/W277014051
  chandrabhaga: { lat: 19.86534, lng: 86.11220 },
};

export function getMapAnchor(id: string): { lat: number; lng: number } | undefined {
  const beach = getBeach(id);
  if (!beach) return undefined;
  return overrides[id] ?? { lat: beach.lat, lng: beach.lng };
}
