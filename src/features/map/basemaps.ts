import type { ShorelineSource } from '../../../shared/geo/shoreline';

/**
 * Basemap configuration for the Leaflet map. Pure, so the choices and the fallback rules can be tested.
 *
 *   satellite : Esri "World Imagery" tiles. Needs NO API key. Esri's terms apply (attribution is
 *               required, and heavy or commercial use needs an Esri account/API key). Check the
 *               current terms before a public launch.
 *   street    : OpenStreetMap standard tiles. No key, but the OSM tile usage policy forbids heavy use
 *               and a production site should use its own or a commercial tile service.
 *
 * Satellite is the default. If it cannot be loaded, the map falls back to the street map and says so.
 * To use another imagery provider, set VITE_SATELLITE_TILE_URL (an https template with {z}, {x}, {y}) and
 * VITE_SATELLITE_ATTRIBUTION. A key placed in that URL is visible in the browser, so use a key that is
 * restricted to your domain.
 */

export type BasemapId = 'satellite' | 'street';

export interface AttributionPart {
  text: string;
  href?: string;
}

export interface Basemap {
  id: BasemapId;
  label: string;
  url: string;
  /** Highest zoom the provider has real tiles for. Beyond it Leaflet stretches the last real tile. */
  maxNativeZoom: number;
  attribution: AttributionPart[];
}

export const DEFAULT_SATELLITE_URL = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const STREET_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const MAP_MIN_ZOOM = 5;
export const MAP_MAX_ZOOM = 19;
/** Fitting a beach never zooms closer than this, which keeps imagery sharp and avoids empty tiles. */
export const FIT_MAX_ZOOM = 17;
export const TILE_ERRORS_BEFORE_FALLBACK = 4;

export interface BasemapEnv {
  VITE_SATELLITE_TILE_URL?: string;
  VITE_SATELLITE_ATTRIBUTION?: string;
}

/** A custom tile URL is accepted only if it is https and has all three placeholders. */
export function isValidTileTemplate(url: string | undefined): url is string {
  if (!url) return false;
  return /^https:\/\//i.test(url) && url.includes('{z}') && url.includes('{x}') && url.includes('{y}');
}

export function getBasemaps(env: BasemapEnv = {}): Record<BasemapId, Basemap> {
  const custom = isValidTileTemplate(env.VITE_SATELLITE_TILE_URL);
  const satelliteAttribution: AttributionPart[] = custom
    ? [{ text: env.VITE_SATELLITE_ATTRIBUTION?.trim() || 'Imagery from a custom provider' }]
    : [
        {
          text: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
          href: 'https://www.esri.com/en-us/legal/terms/full-master-agreement',
        },
      ];
  return {
    satellite: {
      id: 'satellite',
      label: 'Satellite',
      url: custom ? (env.VITE_SATELLITE_TILE_URL as string) : DEFAULT_SATELLITE_URL,
      maxNativeZoom: 17,
      attribution: satelliteAttribution,
    },
    street: {
      id: 'street',
      label: 'Street',
      url: STREET_URL,
      maxNativeZoom: 19,
      attribution: [{ text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' }],
    },
  };
}

export interface Fallback {
  next: BasemapId | null;
  notice: string;
}

/** What to do when the active basemap keeps failing to load. */
export function fallbackAfterFailure(current: BasemapId): Fallback {
  if (current === 'satellite') {
    return { next: 'street', notice: 'Satellite imagery could not be loaded, so the street map is shown instead.' };
  }
  return { next: null, notice: 'Map tiles could not be loaded.' };
}

/** Attribution to display: the basemap's own, plus OpenStreetMap when the coastline came from it. */
export function attributionFor(base: Basemap, geometrySource: ShorelineSource | null): AttributionPart[] {
  const parts = [...base.attribution];
  if (geometrySource === 'osm-coastline') {
    parts.push({ text: 'Coastline © OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' });
  }
  return parts;
}
