import { FieldDesk, ExerciseInbox } from '../../FieldDesk';
import { CoastPanel } from '../../CoastPanel';
import { RegistrySummary } from './RegistrySummary';
import { useEffect, useState } from 'react';
import { authorizedBeachIds, type UserAccess } from '../../../shared/access';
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
  NoticeStrip,
  PageFooter,
  RiskLegend,
  SimulatedBanner,
  ZonesPanel,
} from './panels';
import { ReportsPanel } from './ReportsPanel';
import { HazardRegistryPanel } from './HazardRegistryPanel';

/**
 * Everything for ONE beach. MonitoringPage renders this with `key={beach.id}`, so switching beach
 * remounts it: the forecast, map, selected zone and map status of the previous beach cannot remain.
 */
const sections={monitoring:'Conditions & map',incidents:'Incidents & assignment',advisories:'Hazards & notices',analytics:'Analytics',reports:'Reports & Gemini'};
type Section=keyof typeof sections;
function BeachWorkspace({ beach, showSimulated, canViewReports, section }: { section:Section; beach: Beach; showSimulated: boolean; canViewReports: boolean }) {
  const [snapshot, setSnapshot] = useState(0);
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const { state: marine, retry } = useMarineConditions(beach.id);

  return (
    <>
      {showSimulated && <SimulatedBanner beach={beach} />}

      <div className="alai-stack" hidden={section!=='monitoring'}>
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
          {section==='monitoring' && <BeachZoneMap beach={beach} includeSimulated={showSimulated} variant="authority" onStatusChange={setMapStatus} />}
        </div>
      </section>

      <ZonesPanel beach={beach} showSimulated={showSimulated} />
      <div className="cc-duo">
        <RiskLegend />
        <DataSourcesPanel mapStatus={mapStatus} marine={marine} />
      </div>
      </div>

      <div hidden={section!=='incidents'} id="desk-incidents" tabIndex={-1}>
        {canViewReports && !showSimulated && <FieldDesk beachId={beach.id} />}
        <HazardRegistryPanel kind="incident" beach={beach} allowed={canViewReports} simulated={showSimulated} />
      </div>
      <div hidden={section!=='advisories'} id="desk-advisories" tabIndex={-1}>
        <HazardRegistryPanel beach={beach} allowed={canViewReports} simulated={showSimulated} />
        {!showSimulated && <CoastPanel beachId={beach.id} manage={canViewReports} />}
        <HazardRegistryPanel kind="advisory" beach={beach} allowed={canViewReports} simulated={showSimulated} />
      </div>
      <section hidden={section!=='analytics'} id="desk-analytics" tabIndex={-1} className="cc-panel">
        <header className="cc-panel__head">
          <h2 className="cc-panel__title">Registry analytics · {beach.name}</h2>
          {canViewReports && !showSimulated && <button type="button" className="ds-btn" onClick={()=>setSnapshot(n=>n+1)}>Refresh snapshot</button>}
        </header>
        <div className="cc-hazard-body">
          {canViewReports && !showSimulated ? <>
            <p className="ds-hint">Private record counts at the times shown. Refresh after changes. Counts do not measure beach safety.</p>
            <RegistrySummary key={snapshot} beachId={beach.id} />
          </> : <p>Private analytics require regional access and demo mode off.</p>}
        </div>
      </section>
      <div hidden={section!=='reports'} id="desk-reports">
        {!showSimulated && <ReportsPanel beach={beach} allowed={canViewReports} />}
      </div>
    </>
  );
}

export function MonitoringPage({ health, access }: { health: HealthState; access: UserAccess }) {
  const { selection, chooseState, chooseBeach } = useBeachSelection();
  const [showSimulated, setShowSimulated] = useState(false);

  const [section,setSection]=useState<Section>('monitoring');
  function open(key:Section) {
    setSection(key);
    setShowSimulated(false);
  }
  useEffect(()=>{
    const change=(event:Event)=>{
      const key=(event as CustomEvent<Section>).detail;
      if(Object.hasOwn(sections,key)) open(key);
    };
    window.addEventListener('alai-section',change);
    return ()=>window.removeEventListener('alai-section',change);
  },[]);
  const beach = selection.beachId ? (getBeach(selection.beachId) ?? null) : null;
  const region = getRegion(selection.stateCode);

  return (
    <div className="cc-page">
      <div id="desk-monitoring" tabIndex={-1}>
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
      </div>

      <NoticeStrip />

      <section id="desk-settings" tabIndex={-1} className="cc-panel cc-region" aria-labelledby="region-heading">
        <header className="cc-panel__head">
          <div className="cc-panel__titles">
            <h2 tabIndex={-1} id="region-heading" className="cc-panel__title">
              Monitoring settings · Region and beach
            </h2>
            <span className="cc-panel__meta">All states and Union Territories can be selected</span>
          </div>
          <label className="cc-switch">
            <input type="checkbox" role="switch" checked={showSimulated} onChange={(event) => {setSection('monitoring');setShowSimulated(event.target.checked);}} />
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
            onStateChange={id=>{chooseState(id);setShowSimulated(false);}}
            onBeachChange={id=>{chooseBeach(id);setShowSimulated(false);}}
          />
          <p className="ds-hint">
            Public monitoring can show any region. Private reports and registry records are limited to your server-assigned authority regions.
          </p>
        </div>
      </section>

      <nav className="alai-nav" aria-label="Authority tools">
        {(Object.keys(sections) as Section[]).map(key=>
          <button key={key} aria-pressed={section===key} onClick={()=>open(key)}>{sections[key]}</button>)}
      </nav>
      {showSimulated && <p className="alai-demo">Simulated map · Opening another tool exits demo mode.</p>}
      <ExerciseInbox choose={(id,track)=>{chooseBeach(id);open(track?'incidents':'monitoring');}}/>
      {beach ? (
        <BeachWorkspace section={section} key={beach.id} beach={beach} showSimulated={showSimulated} canViewReports={authorizedBeachIds(access).includes(beach.id)} />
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
