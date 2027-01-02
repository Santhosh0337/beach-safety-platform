import type { Beach } from '../../shared/geo/beaches';
import {OnDemand} from './OnDemand';
import {lazy,Suspense,useState} from 'react';
import {Skeleton} from '../Skeleton';
import type {Panel} from './workspaces';
import type {UserRole} from '../../shared/access';
const BeachZoneMap=lazy(()=>import('../features/map/BeachZoneMap').then(m=>({default:m.BeachZoneMap})));
const BeachOverview=lazy(()=>import('./BeachOverview').then(m=>({default:m.BeachOverview})));
import { ConditionTiles } from './ConditionTiles';
const ReportEntry=lazy(()=>import('./ReportEntry').then(m=>({default:m.ReportEntry})));
import { RiskCard } from './RiskCard';
const FieldDesk=lazy(()=>import('../FieldDesk').then(m=>({default:m.FieldDesk})));
const CoastPanel=lazy(()=>import('../CoastPanel').then(m=>({default:m.CoastPanel})));
import { VisitorIcon } from './visitorIcons';

/**
 * Everything shown for ONE beach. TouristPage renders this with `key={beach.id}`, so switching beach
 * remounts the whole view: no forecast, zone, map overlay or form text from the previous beach can
 * remain on screen.
 */
export function BeachView({
  beach, role, panel, onCreated,
  showSimulated,
  onToggleSimulated,
}: {
  beach: Beach; role:UserRole; panel:Panel; onCreated:()=>void;
  showSimulated: boolean;
  onToggleSimulated: (value: boolean) => void;
}) {
  const [coverage,setCoverage]=useState(false);
  const notices=panel==='info'||(role==='fisherman' && panel==='conditions');
  const desk=['create','exercises','history'].includes(panel);
  return (
    <>
      <div id="overview" hidden={panel!=='conditions'}>
      {panel==='conditions' && <>
      {role==='fisherman' && <p className="alai-demo">Fishing suitability is unassessed. Review restrictions and wind before planning a trip.</p>}
      <section id="conditions" className="vs-section" aria-labelledby="vs-conditions-title">
        <div className="vs-section__head">
          <h2 id="vs-conditions-title" className="vs-h2">
            Conditions near {beach.name}
          </h2>
          <p className="vs-hint">Forecast · Modelled sea conditions, not direct beach measurements.</p>
        </div>
        {beach.marineDataSupported ? (
          <div className="vs-conditions">
            <RiskCard
              beachId={beach.id}
              beachName={beach.name}
              extraNote={`The prototype applies the same illustrative sea-state rules to every beach. They have not been validated for ${beach.name}.`}
            />
            <ConditionTiles beachId={beach.id} beachName={beach.name} />
          </div>
        ) : (
          <div className="vs-empty" role="status">
            <p className="vs-empty__title">Marine forecast currently unavailable for this location.</p>
            <p className="vs-empty__text">No forecast is shown, and no other beach&rsquo;s forecast is used instead.</p>
          </div>
        )}
      </section>

      <details open={coverage} onToggle={e=>setCoverage(e.currentTarget.open)}>
        <summary>Location and data coverage</summary>
        {coverage && <Suspense fallback={<Skeleton/>}><BeachOverview beach={beach}/></Suspense>}
      </details>
      </>}
      </div>
      <section hidden={panel!=='map'} id="map" className="vs-section" aria-labelledby="vs-map-title">
        <div className="vs-section__head">
          <h2 id="vs-map-title" className="vs-h2">
            Beach safety map
          </h2>
          <p className="vs-hint">
            Live information is beach-wide unless verified zone records are available. No colour or absence of a colour
            establishes that an area is safe.
          </p>
        </div>
        <label className="vs-demo">
          <input type="checkbox" role="switch" checked={showSimulated} onChange={(event) => onToggleSimulated(event.target.checked)} />
          <span>
            <strong>Demonstration mode</strong>
            <span className="vs-hint"> Show clearly labelled SIMULATED example zones (not real conditions)</span>
          </span>
        </label>
        {panel==='map' && <Suspense fallback={<Skeleton label="Loading map"/>}><BeachZoneMap beach={beach} includeSimulated={showSimulated} variant="visitor" /></Suspense>}
      </section>

      <section hidden={!notices} id="info" className="vs-section" aria-labelledby="vs-info-title">
        <div className="vs-section__head">
          <h2 id="vs-info-title" className="vs-h2">
            Hazards, advisories and facilities
          </h2>
          <p className="vs-hint">Check the source and expiry of each entry.</p>
        </div>
        {notices && <Suspense fallback={<Skeleton/>}><CoastPanel beachId={beach.id} /></Suspense>}
      </section>

      <section hidden={panel!=='help'} id="help" className="vs-section" aria-labelledby="vs-help-title">
        <div className="vs-section__head">
          <h2 id="vs-help-title" className="vs-h2">
            Report a hazard or get help
          </h2>

        </div>
        <div className="vs-help">
          <div className="vs-panel">
            <div className="vs-panel__inner">
              <h3 className="vs-panel__title">
                <VisitorIcon name="phone" size={20} /> Emergency guidance
              </h3>
              <p>
                Follow instructions from lifeguards and local authorities, and observe posted beach warnings. Do not rely on this
                prototype to decide whether entering the water is safe.
              </p>
              <a className="vs-btn vs-btn--sos" href="tel:112">
                Call 112
              </a>
            </div>
          </div>
          <div className="vs-panel">
            <div className="vs-panel__inner">
              <OnDemand active={panel==='help'}>
                {showSimulated ? <p>Turn demonstration mode off to submit a report.</p> : <ReportEntry beachId={beach.id} beachName={beach.name} />}
              </OnDemand>
            </div>
          </div>
        </div>
      </section>
      <div id="exercises" hidden={!desk}>
        <OnDemand active={desk}>
        <FieldDesk beachId={beach.id} mode={panel==='create'?'create':panel==='history'?'history':
          role==='lifeguard'||role==='fisherman'?'active':'all'} onCreated={onCreated}/>
        </OnDemand>
      </div>
    </>
  );
}
