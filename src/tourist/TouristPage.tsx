import { ExerciseInbox } from '../FieldDesk';
import { useState } from 'react';
import { getBeach } from '../../shared/geo/beaches';
import { getRegion } from '../../shared/geo/states';
import { RegionBeachPicker } from '../features/geo/RegionBeachPicker';
import { useBeachSelection } from '../features/geo/useBeachSelection';
import { BeachView } from './BeachView';
import { Hero } from './Hero';
import { TouristTopBar } from './TouristTopBar';
import { VisitorIcon } from './visitorIcons';
import './visitor.css';

export function TouristPage() {
  const { selection, chooseState, chooseBeach } = useBeachSelection();
  const [showSimulated, setShowSimulated] = useState(false);

  const beach = selection.beachId ? (getBeach(selection.beachId) ?? null) : null;
  const region = getRegion(selection.stateCode);

  return (
    <div className="vs">
      <a className="vs-skip" href="#main">
        Skip to main content
      </a>
      <TouristTopBar />

      <div className="vs-emergency" role="note">
        <div className="vs-wrap vs-emergency__in">
          <p className="vs-emergency__text">
            <VisitorIcon name="phone" size={20} />
            <span>
              <strong>Real emergency in India? Call 112.</strong> This hackathon prototype does not contact emergency services,
              police or lifeguards. Its forecast and indicator are not official safety information.
            </span>
          </p>
          <a className="vs-btn vs-btn--sos" href="tel:112">
            Call 112
          </a>
        </div>
      </div>

      <main id="main" className="vs-main vs-wrap" tabIndex={-1}>
        <div className="vs-hero-wrap">
          <Hero beach={beach} />
        </div>

        <section id="beaches" className="vs-section" aria-labelledby="vs-beaches-title">
          <div className="vs-section__head">
            <h2 id="vs-beaches-title" className="vs-h2">
              Choose your state and beach
            </h2>
            <p className="vs-hint">
              Select any state or Union Territory. You can change region or beach at any time; no location access is needed.
            </p>
          </div>
          <div className="vs-card vs-pad-lg">
            <RegionBeachPicker
              stateCode={selection.stateCode}
              beachId={selection.beachId}
              onStateChange={chooseState}
              onBeachChange={chooseBeach}
            />
          </div>
        </section>

        {!showSimulated && <ExerciseInbox choose={chooseBeach} />}
        {beach ? (
          <BeachView key={beach.id} beach={beach} showSimulated={showSimulated} onToggleSimulated={setShowSimulated} />
        ) : (
          <section className="vs-section" aria-live="polite">
            <div className="vs-empty">
              <p className="vs-empty__title">No beach selected</p>
              <p className="vs-empty__text">
                {region ? `${region.name} has no beach selected.` : 'Choose a state or Union Territory above.'} Pick another state, or
                a beach from the list when one is registered. No forecast or safety information is shown without a beach.
              </p>
            </div>
          </section>
        )}

        <p className="vs-foot">
          Prototype limitations: forecasts may be delayed or unavailable; the indicator uses limited modelled evidence and cannot
          detect rip currents or all local hazards. The beach directory is an initial list, not a catalogue of every beach, and a
          listed beach does not have verified safety data. No emergency dispatch or case-management service is provided here.
        </p>
      </main>
    </div>
  );
}
