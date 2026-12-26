import type { Beach } from '../../shared/geo/beaches';
import { BeachZoneMap } from '../features/map/BeachZoneMap';
import { BeachOverview } from './BeachOverview';
import { ConditionTiles } from './ConditionTiles';
import { ReportEntry } from './ReportEntry';
import { RiskCard } from './RiskCard';
import { FieldDesk } from '../FieldDesk';
import { CoastPanel } from '../CoastPanel';
import { VisitorIcon } from './visitorIcons';

/**
 * Everything shown for ONE beach. TouristPage renders this with `key={beach.id}`, so switching beach
 * remounts the whole view: no forecast, zone, map overlay or form text from the previous beach can
 * remain on screen.
 */
export function BeachView({
  beach,
  showSimulated,
  onToggleSimulated,
}: {
  beach: Beach;
  showSimulated: boolean;
  onToggleSimulated: (value: boolean) => void;
}) {
  return (
    <>
      <section id="overview" className="vs-section" aria-labelledby="vs-overview-title">
        <div className="vs-section__head">
          <h2 id="vs-overview-title" className="vs-h2">
            {beach.name}
          </h2>
          <p className="vs-hint">Beach overview</p>
        </div>
        <BeachOverview beach={beach} />
      </section>

      <section id="conditions" className="vs-section" aria-labelledby="vs-conditions-title">
        <div className="vs-section__head">
          <h2 id="vs-conditions-title" className="vs-h2">
            Conditions near {beach.name}
          </h2>
          <p className="vs-hint">Modelled forecast information, not direct measurements at the beach.</p>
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

      <section id="map" className="vs-section" aria-labelledby="vs-map-title">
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
        <BeachZoneMap beach={beach} includeSimulated={showSimulated} variant="visitor" />
      </section>

      <section id="info" className="vs-section" aria-labelledby="vs-info-title">
        <div className="vs-section__head">
          <h2 id="vs-info-title" className="vs-h2">
            Hazards, advisories and facilities
          </h2>
          <p className="vs-hint">Check the source and expiry of each entry.</p>
        </div>
        <CoastPanel beachId={beach.id} />
      </section>

      <section id="help" className="vs-section" aria-labelledby="vs-help-title">
        <div className="vs-section__head">
          <h2 id="vs-help-title" className="vs-h2">
            Report a hazard or get help
          </h2>
          <p className="vs-hint">In a real emergency in India, call 112. This prototype does not contact emergency services.</p>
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
              {showSimulated ? <p>Turn demonstration mode off to submit a report.</p> : <ReportEntry beachId={beach.id} beachName={beach.name} />}
            </div>
          </div>
        </div>
        <div id="exercises">{showSimulated ? <p>Turn demonstration mode off to open private exercises.</p> : <FieldDesk beachId={beach.id} />}</div>
      </section>
    </>
  );
}
