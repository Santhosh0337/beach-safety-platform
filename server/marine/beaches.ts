import { BEACHES } from '../../shared/geo/beaches.js';
import type { BeachCoordinates } from '../types/marine.js';

/**
 * Beaches the marine forecast API will serve, derived from the central beach registry
 * (shared/geo/beaches.ts) so that identities and coordinates are defined in exactly one place.
 * A beach is served only if it is active and flagged as marine-supported.
 */
export const MARINE_BEACHES: BeachCoordinates[] = BEACHES.filter(
  (beach) => beach.active && beach.marineDataSupported,
).map((beach) => ({
  beachId: beach.id,
  latitude: beach.lat,
  longitude: beach.lng,
}));

export function getMarineBeach(
  beachId: string,
): BeachCoordinates | undefined {
  return MARINE_BEACHES.find((beach) => beach.beachId === beachId);
}
