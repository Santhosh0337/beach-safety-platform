import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DataBadge } from '../../components/ui/DataBadge';
import type { Beach } from '../../../shared/geo/beaches';
import { getMapAnchor } from '../../../shared/geo/mapAnchors';
import type { MapGeometryInfo } from '../../../shared/geo/mapModel';
import {
  ZONE_LEVEL_COLOR,
  ZONE_LEVEL_LABEL,
  displayLevel,
  type BeachZone,
} from '../../../shared/geo/zones';
import type { MapStatus, SimulatedIncident } from '../../types/monitoring';
import {
  FIT_MAX_ZOOM,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  TILE_ERRORS_BEFORE_FALLBACK,
  attributionFor,
  fallbackAfterFailure,
  getBasemaps,
  type BasemapId,
} from './basemaps';
import { fitPadding } from './fitPadding';
import { occupiedOverlaySpace } from './overlayLayout';
import { observeMapLabels, type MapLabelEntry } from './mapLabelLayer';
import { zoneLabelParts, zoneLabelPoint } from './zoneLabels';

interface BeachMapProps {
  beach: Beach;
  zones: readonly BeachZone[];
  /** Outline basis and fit bounds for this beach, from the shared map model. */
  geometry: MapGeometryInfo;
  selectedZoneId: string | null;
  onSelectZone: (id: string | null) => void;
  /** Simulated incident markers (authority map in demonstration mode only). */
  incidents?: readonly SimulatedIncident[];
  /** Called when tile loading proves the basemap works or has failed. */
  onStatusChange?: (status: MapStatus) => void;
  /** Authority variant shows the layer-status bar. */
  showLayerBar?: boolean;
}

const BASEMAPS = getBasemaps({
  VITE_SATELLITE_TILE_URL: import.meta.env.VITE_SATELLITE_TILE_URL as string | undefined,
  VITE_SATELLITE_ATTRIBUTION: import.meta.env.VITE_SATELLITE_ATTRIBUTION as string | undefined,
});
const BASE_IDS: BasemapId[] = ['satellite', 'street'];
const STATION_COLOR = '#0b1f33';
const SIM_COLOR = '#6d28d9';

type LL = [number, number];

/** GeoJSON positions are [longitude, latitude]; Leaflet wants [latitude, longitude]. */
function toLatLngs(zone: BeachZone): L.LatLngExpression[][] | L.LatLngExpression[][][] {
  const flip = (ring: number[][]): LL[] => ring.map(([lng, lat]) => [lat, lng]);
  if (zone.geometry.type === 'Polygon') return zone.geometry.coordinates.map(flip);
  return zone.geometry.coordinates.map((polygon) => polygon.map(flip));
}

/** Builds popup content with text nodes only, so no value is ever parsed as HTML. */
function popupContent(rows: { cls: string; text: string }[]): HTMLElement {
  const root = document.createElement('div');
  root.className = 'ds-popup';
  for (const row of rows) {
    const el = document.createElement('p');
    el.className = row.cls;
    el.textContent = row.text;
    root.appendChild(el);
  }
  return root;
}

/** Zone label drawn on the map: section letter, plain-words status and a SIM tag. Text nodes only. */
function zoneLabelElement(zone: BeachZone, level: string): HTMLElement {
  const parts = zoneLabelParts(zone);
  const root = document.createElement('div');
  root.className = `ds-zlabel ds-zlabel--${level}`;
  root.setAttribute('aria-label', parts.ariaLabel);
  if (parts.id) {
    const id = document.createElement('span');
    id.className = 'ds-zlabel__id';
    id.textContent = parts.id;
    root.appendChild(id);
  }
  const text = document.createElement('span');
  text.className = 'ds-zlabel__text';
  text.textContent = parts.status;
  root.appendChild(text);
  if (parts.simulated) {
    const sim = document.createElement('span');
    sim.className = 'ds-zlabel__sim';
    sim.textContent = 'SIM';
    root.appendChild(sim);
  }
  return root;
}

const fmtLat = (value: number) => `${value.toFixed(4)}° N`;
const fmtLng = (value: number) => `${value.toFixed(4)}° E`;

export function BeachMap({
  beach,
  zones,
  geometry,
  selectedZoneId,
  onSelectZone,
  incidents = [],
  onStatusChange,
  showLayerBar = false,
}: BeachMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { lat: anchorLat, lng: anchorLng } = getMapAnchor(beach.id) ?? beach;
  const { lat: mapLat, lng: mapLng } = geometry.marker ?? { lat: anchorLat, lng: anchorLng };
  const markerMapped = geometry.marker?.basis === 'mapped-coastline';
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayersRef = useRef<Record<BasemapId, L.TileLayer> | null>(null);
  const statusCallbackRef = useRef<BeachMapProps['onStatusChange']>(undefined);
  const selectRef = useRef(onSelectZone);
  const reportRef = useRef<(next: MapStatus) => void>(() => undefined);
  const [zoomLevel, setZoomLevel] = useState<number>(beach.zoom);
  const [status, setStatus] = useState<MapStatus>('loading');
  const [baseId, setBaseId] = useState<BasemapId>('satellite');
  const [notice, setNotice] = useState<string | null>(null);
  const [hiddenLabels, setHiddenLabels] = useState(0);
  const baseIdRef = useRef<BasemapId>('satellite');
  const initialBeachRef = useRef({ lat: mapLat, lng: mapLng, zoom: beach.zoom });

  // Where "fit to this beach" goes. Held in a ref so the map callbacks never see stale values.
  const boundsKey = geometry.bounds ? geometry.bounds.flat().join(',') : 'none';
  const fitTargetRef = useRef({ bounds: geometry.bounds, lat: mapLat, lng: mapLng, zoom: beach.zoom });
  const needsFitRef = useRef(true);
  const hasFittedRef = useRef(false);

  useEffect(() => {
    statusCallbackRef.current = onStatusChange;
    selectRef.current = onSelectZone;
    fitTargetRef.current = { bounds: geometry.bounds, lat: mapLat, lng: mapLng, zoom: beach.zoom };
  });

  /** Zooms to the selected beach: its zone geometry when there is one, otherwise its reference point. */
  const fitToBeach = useCallback((animate: boolean): boolean => {
    const map = mapRef.current;
    if (!map) return false;
    const size = map.getSize();
    if (size.x === 0 || size.y === 0) return false; // hidden or not laid out yet: retry on resize
    const target = fitTargetRef.current;
    if (target.bounds) {
      // Measure the real overlays so wrapped titles/attribution do not hide the beach.
      const viewport = containerRef.current;
      const stage = viewport?.parentElement;
      const rect = viewport?.getBoundingClientRect();
      const id = stage?.querySelector('.ds-map__id')?.getBoundingClientRect();
      const controls = stage?.querySelector('.ds-map__controls')?.getBoundingClientRect();
      const stack = stage?.querySelector('.ds-map__stack')?.getBoundingClientRect();
      const attr = stage?.querySelector('.ds-map__attr')?.getBoundingClientRect();
      const occupied = rect ? occupiedOverlaySpace(rect, { title: id, controls, note: stack, attribution: attr })
        : { top: 0, right: 0, bottom: 0 };
      const padding = fitPadding(size.x, size.y, occupied);
      map.fitBounds(L.latLngBounds(target.bounds), { ...padding, maxZoom: FIT_MAX_ZOOM, animate });
    } else {
      map.setView([target.lat, target.lng], target.zoom, { animate });
    }
    return true;
  }, []);

  // Create the Leaflet map once; remove it on unmount (also covers React StrictMode remounts).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const { lat, lng, zoom } = initialBeachRef.current;
    const map = L.map(container, {
      center: [lat, lng],
      zoom,
      zoomControl: false,
      attributionControl: false,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      // Fractional zoom steps let a beach fill the map instead of stopping a whole level short.
      zoomSnap: 0.25,
    });

    // Report only real transitions, so tile events do not cause redundant renders.
    let reported: MapStatus = 'loading';
    const report = (next: MapStatus) => {
      if (next === reported) return;
      reported = next;
      setStatus(next);
      statusCallbackRef.current?.(next);
    };
    reportRef.current = report;

    // One tile layer per basemap. Each counts its own consecutive errors, and only the ACTIVE one can
    // report the map as ready or trigger the fallback to the street map.
    const layers = {} as Record<BasemapId, L.TileLayer>;
    for (const id of BASE_IDS) {
      const base = BASEMAPS[id];
      const layer = L.tileLayer(base.url, { maxZoom: MAP_MAX_ZOOM, maxNativeZoom: base.maxNativeZoom });
      let consecutiveErrors = 0;
      layer.on('tileload', () => {
        consecutiveErrors = 0;
        if (baseIdRef.current === id) report('ready');
      });
      layer.on('tileerror', () => {
        if (baseIdRef.current !== id) return;
        consecutiveErrors += 1;
        if (consecutiveErrors < TILE_ERRORS_BEFORE_FALLBACK) return;
        consecutiveErrors = 0;
        const fallback = fallbackAfterFailure(id);
        setNotice(fallback.notice);
        if (fallback.next) {
          baseIdRef.current = fallback.next;
          setBaseId(fallback.next);
        } else {
          report('unavailable');
        }
      });
      layers[id] = layer;
    }
    tileLayersRef.current = layers;
    layers[baseIdRef.current].addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    map.on('zoomend', () => setZoomLevel(map.getZoom()));
    map.on('click', () => selectRef.current(null));
    mapRef.current = map;

    // Keep tiles correct when the layout changes size (responsive breakpoints, side panels), and run a
    // fit that had to wait for the container to have a size.
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      if (needsFitRef.current && fitToBeach(false)) {
        needsFitRef.current = false;
        hasFittedRef.current = true;
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      tileLayersRef.current = null;
    };
  }, [fitToBeach]);

  // Switch the active basemap (user choice or automatic fallback).
  useEffect(() => {
    const map = mapRef.current;
    const layers = tileLayersRef.current;
    if (!map || !layers) return;
    baseIdRef.current = baseId;
    for (const id of BASE_IDS) {
      if (id === baseId) {
        if (!map.hasLayer(layers[id])) layers[id].addTo(map);
      } else if (map.hasLayer(layers[id])) {
        map.removeLayer(layers[id]);
      }
    }
  }, [baseId]);

  // Fit the map to the selected beach whenever its geometry (or the beach itself) changes. The first fit
  // is immediate; later ones animate. A fit that cannot run yet is retried when the container is sized.
  useEffect(() => {
    const done = fitToBeach(hasFittedRef.current);
    needsFitRef.current = !done;
    if (done) hasFittedRef.current = true;
  }, [boundsKey, mapLat, mapLng, beach.zoom, fitToBeach]);

  // Station marker, zone polygons, zone labels and (demonstration) incident markers. The layer group is
  // cleared first, so overlays of a previous beach or a previous mode can never remain on the map.
  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    const viewport = containerRef.current;
    if (!group || !map || !viewport) return;
    group.clearLayers();
    const labels: MapLabelEntry[] = [];
    const referencePoints: L.LatLngExpression[] = [[mapLat, mapLng]];

    const station = L.circleMarker([mapLat, mapLng], {
      radius: 6,
      fillColor: STATION_COLOR,
      fillOpacity: 1,
      color: '#ffffff',
      weight: 2.5,
    });
    station.bindPopup(
      popupContent([
        { cls: 'ds-popup__tag', text: markerMapped ? 'Mapped coastline reference' : 'Map reference point' },
        { cls: 'ds-popup__title', text: beach.name },
        { cls: 'ds-popup__mono', text: `${fmtLat(mapLat)}, ${fmtLng(mapLng)}` },
        { cls: 'ds-popup__text', text: `${beach.city ?? beach.district}, ${beach.state}` },
        {
          cls: 'ds-popup__text',
          text: markerMapped ? 'Approximate point on mapped coastline; not a surveyed location or beach access point.' : 'Approximate map reference; not a beach access point.',
        },
      ]),
    );

    const satellite = baseId === 'satellite';
    for (const zone of zones) {
      const { level } = displayLevel(zone);
      const color = ZONE_LEVEL_COLOR[level];
      const selected = zone.id === selectedZoneId;
      const simulated = zone.source === 'simulated';
      const polygon = L.polygon(toLatLngs(zone) as L.LatLngExpression[][], {
        // White outlines read best on imagery; on the light street map the zone colour is used instead.
        color: satellite ? '#ffffff' : color,
        weight: selected ? 3.5 : 1.8,
        opacity: satellite ? 0.95 : 1,
        dashArray: simulated ? '7 5' : undefined,
        fillColor: color,
        // Translucent so the beach and shoreline stay visible through the zone.
        fillOpacity: selected ? 0.55 : 0.38,
        bubblingMouseEvents: false,
      });
      polygon.bindTooltip(`${simulated ? 'SIMULATED · ' : ''}${zone.name} · ${ZONE_LEVEL_LABEL[level]}`, {
        sticky: true,
        className: 'ds-zone-tip',
      });
      polygon.on('click', () => selectRef.current(zone.id));
      group.addLayer(polygon);
      if (selected) polygon.bringToFront();

      const point = zoneLabelPoint(zone);
      if (point) {
        const pill = zoneLabelElement(zone, level);
        const line = document.createElement('span');
        line.className = 'ds-zlabel__leader';
        const content = document.createElement('div');
        content.append(line, pill);
        const marker = L.marker(point, {
          icon: L.divIcon({ className: 'ds-zlabel-wrap', html: content, iconSize: [0, 0] }),
          interactive: false,
          keyboard: false,
        });
        group.addLayer(marker);
        labels.push({ id: zone.id, marker, pill, line });
      }
    }

    // Keep the reference visible above the zone fills.
    group.addLayer(station);

    for (const incident of incidents) {
      const [dLat, dLng] = incident.centerOffset ?? [0.0015, 0.0015];
      const position: [number, number] = [anchorLat + dLat, anchorLng + dLng];
      referencePoints.push(position);
      const marker = L.circleMarker(position, {
        radius: 6,
        fillColor: SIM_COLOR,
        fillOpacity: 0.95,
        color: '#ffffff',
        weight: 2,
      });
      marker.bindTooltip('SIM', { permanent: true, direction: 'top', offset: [0, -6], className: 'ds-sim-tip' });
      marker.bindPopup(
        popupContent([
          { cls: 'ds-popup__tag ds-popup__tag--sim', text: 'Simulated' },
          { cls: 'ds-popup__title', text: incident.label },
          { cls: 'ds-popup__text', text: `Status: ${incident.status}` },
          { cls: 'ds-popup__warn', text: 'Simulated test record. Not a real incident.' },
        ]),
      );
      group.addLayer(marker);
    }
    return observeMapLabels(map, viewport, labels, referencePoints, selectedZoneId, setHiddenLabels);
  }, [beach, mapLat, mapLng, anchorLat, anchorLng, markerMapped, zones, selectedZoneId, incidents, baseId]);

  const chooseBase = (id: BasemapId) => {
    if (id === baseId) return;
    setNotice(null);
    reportRef.current('loading');
    setBaseId(id);
  };

  const hasSimulated = zones.some((zone) => zone.source === 'simulated');
  const base = BASEMAPS[baseId];
  const attribution = attributionFor(base, geometry.source);
  const zoneLayerText = zones.length === 0 ? 'No zone overlay' : zones.some(zone => zone.source === 'live-model') ? 'Beach-wide model indicator' : zones.some(zone => zone.source === 'authority') ? 'Authority records' : 'Verified records';

  return (
    <div className="ds-map">
      <div className="ds-map__stage">
      <div className="ds-map__id">
        <span className="ds-map__id-name">{beach.name}</span>
        <span className="ds-map__id-coords">
          {fmtLat(mapLat)} · {fmtLng(mapLng)} · Z{Number(zoomLevel.toFixed(1))}
        </span>
      </div>

      <div className="ds-map__controls" role="group" aria-label="Map controls">
        <button type="button" className="ds-map__btn" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in" title="Zoom in">
          +
        </button>
        <button type="button" className="ds-map__btn" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out" title="Zoom out">
          −
        </button>
        <button
          type="button"
          className="ds-map__btn ds-map__btn--text"
          onClick={() => fitToBeach(true)}
          aria-label={`Fit the map to ${beach.name}`}
          title="Fit to the beach"
        >
          Fit
        </button>
        {BASE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={id === baseId ? 'ds-map__btn ds-map__btn--text is-active' : 'ds-map__btn ds-map__btn--text'}
            aria-pressed={id === baseId}
            aria-label={`${BASEMAPS[id].label} basemap`}
            title={`${BASEMAPS[id].label} basemap`}
            onClick={() => chooseBase(id)}
          >
            {id === 'satellite' ? 'SAT' : 'MAP'}
          </button>
        ))}
      </div>

      <div
        ref={containerRef}
        className="ds-map__viewport"
        role="region"
        aria-label={`Interactive map of ${beach.name}`}
      />

      {status === 'unavailable' && (
        <div className="ds-map__fail" role="alert">
          <p className="ds-map__fail-title">Map unavailable</p>
          <p className="ds-hint">
            Basemap tiles could not be loaded. Check the network connection. The beach reference point is still shown above,
            but no geography is displayed.
          </p>
        </div>
      )}

      <div className="ds-map__stack">
        {notice && status !== 'unavailable' && (
          <p className="ds-map__notice" role="status">
            {notice}
          </p>
        )}
        <p className="ds-map__geo" role="note" title={geometry.note}>
          {geometry.shortNote}
        </p>
      </div>

      <p className="ds-map__attr">
        {attribution.map((part, index) => (
          <span key={part.text}>
            {index > 0 ? ' · ' : ''}
            {part.href ? (
              <a href={part.href} target="_blank" rel="noopener noreferrer">
                {part.text}
              </a>
            ) : (
              part.text
            )}
          </span>
        ))}
      </p>
      </div>

      {hiddenLabels > 0 && (
        <p className="ds-map__label-note">Some zone labels do not fit at this view. Zoom in or see Zone details for all assessments.</p>
      )}
      {showLayerBar && (
        <div className="ds-map__layers" aria-label="Map layer status">
          <span className="ds-layer">
            <span className="ds-layer__k">Basemap</span>
            <span>{baseId === 'satellite' ? 'Satellite imagery' : 'OpenStreetMap'}</span>
          </span>
          <span className="ds-layer">
            <span className="ds-layer__k">Safety zones</span>
            {hasSimulated ? <DataBadge provenance="simulated" /> : <span>{zoneLayerText}</span>}
          </span>
          <span className="ds-layer">
            <span className="ds-layer__k">Zone outlines</span>
            <span>{!geometry.available ? 'None' : geometry.accuracy === 'derived-from-osm' ? 'From mapped coastline' : 'Illustrative'}</span>
          </span>
          <span className="ds-layer">
            <span className="ds-layer__k">Incidents</span>
            {incidents.length > 0 ? <DataBadge provenance="simulated" /> : <span>No data</span>}
          </span>
        </div>
      )}
    </div>
  );
}
