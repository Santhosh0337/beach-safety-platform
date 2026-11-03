import { useMemo, useState } from 'react';
import type { Beach } from '../../../shared/geo/beaches';
import { NO_ZONE_DATA_MESSAGE, getZonesForBeach } from '../../../shared/geo/zones';
import { SIMULATED_INCIDENTS } from '../../data/demo';
import type { MapStatus } from '../../types/monitoring';
import { BeachMap } from './BeachMap';
import { ZoneDetail, ZoneLegend, ZoneList } from './ZonePanels';

/**
 * The beach safety map, used by BOTH the visitor page and the authority dashboard. Both get their
 * zones from the same shared records (shared/geo/zones.ts), so the two views cannot disagree.
 *
 * The parent must key this component by beach id so that nothing, including the selected zone and
 * the map itself, can survive a beach switch.
 */
export function BeachZoneMap({
  beach,
  includeSimulated,
  variant,
  onStatusChange,
}: {
  beach: Beach;
  includeSimulated: boolean;
  variant: 'visitor' | 'authority';
  onStatusChange?: (status: MapStatus) => void;
}) {
  const zones = useMemo(() => getZonesForBeach(beach.id, { includeSimulated }), [beach.id, includeSimulated]);
  const incidents = useMemo(
    () => (variant === 'authority' && includeSimulated ? SIMULATED_INCIDENTS.filter((item) => item.beachId === beach.id) : []),
    [beach.id, includeSimulated, variant],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // A stale id (zones changed) resolves to no selection instead of an old beach's zone.
  const selected = zones.find((zone) => zone.id === selectedId) ?? null;

  return (
    <div className={`ds-mapwrap ds-mapwrap--${variant}`}>
      <div>
        <BeachMap
          beach={beach}
          zones={zones}
          selectedZoneId={selected ? selected.id : null}
          onSelectZone={setSelectedId}
          incidents={incidents}
          onStatusChange={onStatusChange}
          showLayerBar={variant === 'authority'}
        />
        {zones.length === 0 && <p className="ds-map-note">{NO_ZONE_DATA_MESSAGE} Colours appear here only when verified zones exist.</p>}
        {zones.length > 0 && zones.some((zone) => zone.source === 'simulated') && (
          <p className="ds-map-note">
            <strong>SIMULATED zones are shown.</strong> They are illustrative demonstration overlays, not surveyed boundaries
            or real hazards.
          </p>
        )}
      </div>

      <aside className="ds-side" aria-label="Map legend and zone details">
        <ZoneLegend showSimulatedKey={zones.some((zone) => zone.source === 'simulated')} />
        <section className="ds-card" aria-labelledby="ds-zone-title">
          <header className="ds-card__head">
            <h3 id="ds-zone-title" className="ds-card__title">
              Zone details
            </h3>
          </header>
          <ZoneList zones={zones} selectedId={selected ? selected.id : null} onSelect={setSelectedId} />
          <ZoneDetail beach={beach} zones={zones} zone={selected} includeSimulated={includeSimulated} variant={variant} />
        </section>
      </aside>
    </div>
  );
}
