import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DataBadge } from '../../components/ui/DataBadge';
import type { Beach } from '../../../shared/geo/beaches';
import {
  ZONE_LEVEL_COLOR,
  ZONE_LEVEL_LABEL,
  displayLevel,
  type BeachZone,
} from '../../../shared/geo/zones';
import type { MapStatus, SimulatedIncident } from '../../types/monitoring';

interface BeachMapProps {
  beach: Beach;
  zones: readonly BeachZone[];
  selectedZoneId: string | null;
  onSelectZone: (id: string | null) => void;
  /** Simulated incident markers (authority map in demonstration mode only). */
  incidents?: readonly SimulatedIncident[];
  /** Called when tile loading proves the basemap works or has failed. */
  onStatusChange?: (status: MapStatus) => void;
  /** Authority variant shows the layer-status bar. */
  showLayerBar?: boolean;
}

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ERRORS_BEFORE_UNAVAILABLE = 4;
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

const fmtLat = (value: number) => `${value.toFixed(4)}° N`;
const fmtLng = (value: number) => `${value.toFixed(4)}° E`;

export function BeachMap({
  beach,
  zones,
  selectedZoneId,
  onSelectZone,
  incidents = [],
  onStatusChange,
  showLayerBar = false,
}: BeachMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const statusCallbackRef = useRef<BeachMapProps['onStatusChange']>(undefined);
  const selectRef = useRef(onSelectZone);
  const [zoomLevel, setZoomLevel] = useState<number>(beach.zoom);
  const [status, setStatus] = useState<MapStatus>('loading');
  const initialBeachRef = useRef({ lat: beach.lat, lng: beach.lng, zoom: beach.zoom });

  useEffect(() => {
    statusCallbackRef.current = onStatusChange;
    selectRef.current = onSelectZone;
  });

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
      minZoom: 5,
      maxZoom: 18,
    });

    const tiles = L.tileLayer(TILE_URL, {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    // Report only real transitions, so tile events do not cause redundant renders.
    let reported: MapStatus = 'loading';
    const report = (next: MapStatus) => {
      if (next === reported) return;
      reported = next;
      setStatus(next);
      statusCallbackRef.current?.(next);
    };

    let consecutiveErrors = 0;
    tiles.on('tileload', () => {
      consecutiveErrors = 0;
      report('ready');
    });
    tiles.on('tileerror', () => {
      consecutiveErrors += 1;
      if (consecutiveErrors >= TILE_ERRORS_BEFORE_UNAVAILABLE) report('unavailable');
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    map.on('zoomend', () => setZoomLevel(map.getZoom()));
    map.on('click', () => selectRef.current(null));
    mapRef.current = map;

    // Keep tiles correct when the layout changes size (responsive breakpoints, side panels).
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Recentre when the beach changes.
  useEffect(() => {
    mapRef.current?.flyTo([beach.lat, beach.lng], beach.zoom, { duration: 1.1, easeLinearity: 0.25 });
  }, [beach.lat, beach.lng, beach.zoom]);

  // Station marker, zone polygons and (demonstration) incident markers. The layer group is cleared
  // first, so overlays of a previous beach or a previous mode can never remain on the map.
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    group.addLayer(
      L.circle([beach.lat, beach.lng], {
        radius: 350,
        color: STATION_COLOR,
        weight: 1,
        opacity: 0.55,
        dashArray: '4 6',
        fillColor: STATION_COLOR,
        fillOpacity: 0.04,
        interactive: false,
      }),
    );
    const station = L.circleMarker([beach.lat, beach.lng], {
      radius: 7,
      fillColor: STATION_COLOR,
      fillOpacity: 1,
      color: '#ffffff',
      weight: 2.5,
    });
    station.bindPopup(
      popupContent([
        { cls: 'ds-popup__tag', text: 'Reference point' },
        { cls: 'ds-popup__title', text: beach.name },
        { cls: 'ds-popup__mono', text: `${fmtLat(beach.lat)}, ${fmtLng(beach.lng)}` },
        { cls: 'ds-popup__text', text: `${beach.city ?? beach.district}, ${beach.state}` },
        {
          cls: 'ds-popup__text',
          text: beach.locationAccuracy === 'verified' ? 'Location verified.' : 'Approximate location.',
        },
      ]),
    );
    group.addLayer(station);

    for (const zone of zones) {
      const { level } = displayLevel(zone);
      const color = ZONE_LEVEL_COLOR[level];
      const selected = zone.id === selectedZoneId;
      const simulated = zone.source === 'simulated';
      const polygon = L.polygon(toLatLngs(zone) as L.LatLngExpression[][], {
        color,
        weight: selected ? 4 : 2,
        dashArray: simulated ? '6 4' : undefined,
        fillColor: color,
        fillOpacity: selected ? 0.4 : 0.22,
        bubblingMouseEvents: false,
      });
      polygon.bindTooltip(`${simulated ? 'SIMULATED · ' : ''}${zone.name} · ${ZONE_LEVEL_LABEL[level]}`, {
        sticky: true,
        className: 'ds-zone-tip',
      });
      polygon.on('click', () => selectRef.current(zone.id));
      group.addLayer(polygon);

      if (simulated) {
        group.addLayer(
          L.tooltip({ permanent: true, direction: 'center', className: 'ds-sim-tip', interactive: false })
            .setLatLng(polygon.getBounds().getCenter())
            .setContent('SIM'),
        );
      }
    }

    for (const incident of incidents) {
      const [dLat, dLng] = incident.centerOffset ?? [0.0015, 0.0015];
      const marker = L.circleMarker([beach.lat + dLat, beach.lng + dLng], {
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
  }, [beach, zones, selectedZoneId, incidents]);

  const hasSimulated = zones.some((zone) => zone.source === 'simulated');

  return (
    <div className="ds-map">
      <div
        ref={containerRef}
        className="ds-map__viewport"
        role="region"
        aria-label={`Interactive map of ${beach.name}`}
      />

      <div className="ds-map__id">
        <span className="ds-map__id-name">{beach.name}</span>
        <span className="ds-map__id-coords">
          {fmtLat(beach.lat)} · {fmtLng(beach.lng)} · Z{zoomLevel}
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
          onClick={() => mapRef.current?.flyTo([beach.lat, beach.lng], beach.zoom)}
          aria-label={`Recentre on ${beach.name}`}
          title="Recentre on the beach"
        >
          Centre
        </button>
      </div>

      {status === 'unavailable' && (
        <div className="ds-map__fail" role="alert">
          <p className="ds-map__fail-title">Map unavailable</p>
          <p className="ds-hint">
            Basemap tiles could not be loaded. Check the network connection. The beach reference point is still shown above,
            but no geography is displayed.
          </p>
        </div>
      )}

      <p className="ds-map__attr">
        ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          OpenStreetMap
        </a>{' '}
        contributors
      </p>

      {showLayerBar && (
        <div className="ds-map__layers" aria-label="Map layer status">
          <span className="ds-layer">
            <span className="ds-layer__k">Basemap</span>
            <span>OpenStreetMap</span>
          </span>
          <span className="ds-layer">
            <span className="ds-layer__k">Safety zones</span>
            {hasSimulated ? <DataBadge provenance="simulated" /> : <span>{zones.length > 0 ? `${zones.length} verified` : 'No verified data'}</span>}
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
