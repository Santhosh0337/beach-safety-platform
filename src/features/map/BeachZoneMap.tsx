import {Skeleton} from '../../Skeleton';
import { useMemo, useState } from 'react';
import type { Beach } from '../../../shared/geo/beaches';
import { buildBeachMapModel, type LiveEvidence } from '../../../shared/geo/mapModel';
import { NO_ZONE_DATA_MESSAGE, displayLevel } from '../../../shared/geo/zones';
import { liveEvidenceForBeach, mapPresentation } from './mapPresentation';
import { SIMULATED_INCIDENTS } from '../../data/demo';
import type { RiskResponse } from '../../tourist/types';
import { useResource } from '../../tourist/useResource';
import type { MapStatus } from '../../types/monitoring';
import { BeachMap } from './BeachMap';
import { ZoneDetail, ZoneLegend, ZoneList } from './ZonePanels';

/**
 * The beach safety map, used by BOTH the visitor page and the authority dashboard. Both get their
 * zones from the same shared records (shared/geo/zones.ts) and the same /api/risk assessment, so
 * the two views cannot disagree.
 *
 * What is drawn is decided by buildBeachMapModel (shared/geo/mapModel.ts), which is tested without a
 * browser. Zones come from exactly one of these, never a mixture:
 *  - demonstration mode ON : SIMULATED sections A to D along the shoreline (green, orange, red, gray)
 *  - demonstration mode OFF: verified or authority zones (none exist yet) plus one beach-wide
 *    indicator computed from the real marine forecast. Missing evidence gives a gray indicator,
 *    and a failed request gives no overlay at all. Nothing is turned into green, and the beach is
 *    not split into sections because the forecast has no detail within a beach.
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
  const { state: risk, reload } = useResource<RiskResponse>(`/api/risk?beachId=${encodeURIComponent(beach.id)}`, false);

  const live = useMemo<LiveEvidence | null>(() => liveEvidenceForBeach(beach.id, risk), [beach.id, risk]);

  const model = useMemo(
    () => buildBeachMapModel({ beachId: beach.id, includeSimulated, live }),
    [beach.id, includeSimulated, live],
  );
  const zones = model.zones;
  const liveZone = zones.find((zone) => zone.id === `live-model-${beach.id}`) ?? null;
  const incidents = useMemo(
    () => (variant === 'authority' && includeSimulated ? SIMULATED_INCIDENTS.filter((item) => item.beachId === beach.id) : []),
    [beach.id, includeSimulated, variant],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // A stale id (zones changed) resolves to no selection instead of an old beach's zone.
  const selected = zones.find((zone) => zone.id === selectedId) ?? null;
  const hasSimulated = zones.some((zone) => zone.source === 'simulated');
  const presentation = mapPresentation(model, risk);

  return (
    <div className={`ds-mapwrap ds-mapwrap--${variant}`}>
      <div className="ds-mapmain">
        <div className={`ds-map-mode ds-map-mode--${model.mode}`}>
          <div className="ds-map-mode__copy" role="status">
            <strong>{presentation.title}</strong>
            <span>{presentation.detail}</span>
          </div>
          {presentation.retry && <button className="ds-map-mode__retry" type="button" onClick={reload}>Retry forecast</button>}
        </div>
        <BeachMap
          beach={beach}
          zones={zones}
          geometry={model.geometry}
          selectedZoneId={selected ? selected.id : null}
          onSelectZone={setSelectedId}
          incidents={incidents}
          onStatusChange={onStatusChange}
          showLayerBar={variant === 'authority'}
        />
        {zones.length === 0 && (
          <p className="ds-map-note">
            {model.emptyMessage ?? NO_ZONE_DATA_MESSAGE}{' '}
            {!includeSimulated && (risk.kind === 'loading'
              ? <Skeleton label="Loading the sea-state indicator"/>
              : 'Unknown is never treated as safe.')}
            {!includeSimulated && live && (
              <>
                <br />
                Beach-wide assessment (no mapped zone): {live.level === 'red' ? 'High risk' : live.level === 'orange' ? 'Elevated' : live.level === 'yellow' ? 'Caution' : live.level === 'green' && !live.authorityEntered && live.reasons.some(reason => reason.trim()) && live.modelTime && Number.isFinite(Date.parse(live.modelTime)) ? 'Lower assessed risk' : 'Unassessed'}.{' '}
                Source: {live.authorityEntered ? 'confirmed record' : risk.kind === 'error' ? 'forecast unavailable' : 'modelled marine forecast'}. {live.reasons.join(' ')}
                {live.modelTime ? ` Forecast valid at ${live.modelTime}.` : ''} This is not a zone-level safety assessment.
              </>
            )}
          </p>
        )}
        {hasSimulated && (
          <p className="ds-map-note ds-map-note--demo">
            <strong>SIMULATED zones are shown.</strong> Sections A to D are illustrative demonstration overlays, not surveyed
            boundaries or real hazards. The live sea-state indicator is hidden while demonstration mode is on.
          </p>
        )}
        {!includeSimulated && liveZone && (
          <p className="ds-map-note">
            {displayLevel(liveZone).level === 'gray'
              ? <>The gray band is a <strong>beach-wide unassessed indicator</strong>. There is not enough current evidence for a risk estimate.</>
              : <>The coloured band is a <strong>beach-wide indicator</strong> from {liveZone.source === 'authority' ? 'a confirmed record' : 'a modelled forecast'}.</>}{' '}
            Its outline is not a surveyed or authority-approved boundary. {model.limitation}
          </p>
        )}
      </div>

      <aside className="ds-side" aria-label="Map legend and zone details">
        <ZoneLegend showSimulatedKey={hasSimulated} geometryNote={model.geometry.note} />
        <section className="ds-card" aria-labelledby="ds-zone-title">
          <header className="ds-card__head">
            <h3 id="ds-zone-title" className="ds-card__title">
              Zone details
            </h3>
          </header>
          <ZoneList zones={zones} selectedId={selected ? selected.id : null} onSelect={setSelectedId} />
          <ZoneDetail beach={beach} zones={zones} zone={selected} includeSimulated={includeSimulated} variant={variant} emptyMessage={model.emptyMessage} />
        </section>
      </aside>
    </div>
  );
}
