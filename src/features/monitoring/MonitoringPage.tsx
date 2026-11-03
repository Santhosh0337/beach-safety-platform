import { useState } from 'react';
import { getBeach, type Beach } from '../../../shared/geo/beaches';
import { getRegion } from '../../../shared/geo/states';
import { OceanBanner } from '../../components/ui/OceanBanner';
import type { HealthState } from '../../hooks/useApiHealth';
import { useMarineConditions } from '../../hooks/useMarineConditions';
import type { MapStatus } from '../../types/monitoring';
import { RegionBeachPicker } from '../geo/RegionBeachPicker';
import { useBeachSelection } from '../geo/useBeachSelection';
import { BeachZoneMap } from '../map/BeachZoneMap';
import { KpiStrip } from './KpiStrip';
import {
  DataSourcesPanel,
  EnvironmentStrip,
  IncidentsPanel,
  NoticeStrip,
  PageFooter,
  RiskLegend,
  SimulatedBanner,
  ZonesPanel,
} from './panels';
import { ReportsPanel } from './ReportsPanel';

/**
 * Everything for ONE beach. MonitoringPage renders this with `key={beach.id}`, so switching beach
 * remounts it: the forecast, map, selected zone and map status of the previous beach cannot remain.
 */
function BeachWorkspace({ beach, showSimulated }: { beach: Beach; showSimulated: boolean }) {
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const { state: marine, retry } = useMarineConditions(beach.id);

  return (
    <>
      {showSimulated && <SimulatedBanner beach={beach} />}

      <KpiStrip beach={beach} marine={marine} showSimulated={showSimulated} />

      <EnvironmentStrip beach={beach} showSimulated={showSimulated} marine={marine} onRetry={retry} />

      <section className="cc-panel" aria-labelledby="map-heading">
        <header className="cc-panel__head">
          <div className="cc-panel__titles">
            <h2 id="map-heading" className="cc-panel__title">
              Coastal monitoring map
            </h2>
            <span className="cc-panel__meta">
              {beach.city ?? beach.district}, {beach.state}
            </span>
          </div>
        </header>
        <div className="cc-mappad">
          <BeachZoneMap beach={beach} includeSimulated={showSimulated} variant="authority" onStatusChange={setMapStatus} />
        </div>
      </section>

      <div className="cc-trio">
        <ZonesPanel beach={beach} showSimulated={showSimulated} />
        <IncidentsPanel beach={beach} showSimulated={showSimulated} />
        <ReportsPanel beach={beach} />
      </div>

      <div className="cc-duo">
        <RiskLegend />
        <DataSourcesPanel mapStatus={mapStatus} marine={marine} />
      </div>
    </>
  );
}

export function MonitoringPage({ health }: { health: HealthState }) {
  const { selection, chooseState, chooseBeach } = useBeachSelection();
  const [showSimulated, setShowSimulated] = useState(false);

  const beach = selection.beachId ? (getBeach(selection.beachId) ?? null) : null;
  const region = getRegion(selection.stateCode);

  return (
    <div className="cc-page">
      <OceanBanner className="cc-banner" labelledBy="cc-banner-title">
        <p className="cc-banner__eyebrow">Authority dashboard · National monitoring</p>
        <h1 id="cc-banner-title" className="cc-banner__title">
          {beach ? beach.name : (region?.name ?? 'Select a region')}
        </h1>
        <p className="cc-banner__lead">
          {beach
            ? `${beach.city ?? beach.district}, ${beach.state} · ${beach.waterBody} · ${beach.lat.toFixed(4)}° N, ${beach.lng.toFixed(4)}° E`
            : 'Choose a state or Union Territory and a beach to monitor.'}
        </p>
      </OceanBanner>

      <NoticeStrip />

      <section className="cc-panel cc-region" aria-labelledby="region-heading">
        <header className="cc-panel__head">
          <div className="cc-panel__titles">
            <h2 id="region-heading" className="cc-panel__title">
              Region and beach
            </h2>
            <span className="cc-panel__meta">All states and Union Territories can be selected</span>
          </div>
          <label className="cc-switch">
            <input type="checkbox" role="switch" checked={showSimulated} onChange={(event) => setShowSimulated(event.target.checked)} />
            <span className="cc-switch__track" aria-hidden="true" />
            <span className="cc-switch__text">
              <span className="cc-switch__title">Demo data</span>
              <span className="cc-switch__state">{showSimulated ? 'On · simulated' : 'Off'}</span>
            </span>
          </label>
        </header>
        <div className="cc-region__body">
          <RegionBeachPicker
            variant="authority"
            stateCode={selection.stateCode}
            beachId={selection.beachId}
            onStateChange={chooseState}
            onBeachChange={chooseBeach}
          />
          <p className="ds-hint">
            Choosing a region filters the beaches shown. It does not grant or restrict access: no regional permissions are enforced
            in this prototype.
          </p>
        </div>
      </section>

      {beach ? (
        <BeachWorkspace key={beach.id} beach={beach} showSimulated={showSimulated} />
      ) : (
        <div className="ds-empty" role="status">
          <p className="ds-empty__title">No beach selected</p>
          <p className="ds-empty__text">
            {region ? `${region.name} has no registered beach to monitor.` : 'Choose a region.'} Pick another state or Union
            Territory. Nothing is shown without a beach, and no data is substituted.
          </p>
        </div>
      )}

      <PageFooter health={health} />
    </div>
  );
}
