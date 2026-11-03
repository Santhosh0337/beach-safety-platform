import { OceanBanner } from '../components/ui/OceanBanner';
import type { Beach } from '../../shared/geo/beaches';

/** Compact national welcome banner. Beach and state selection live in the picker section below. */
export function Hero({ beach }: { beach: Beach | null }) {
  return (
    <OceanBanner labelledBy="vs-hero-title">
      <p className="vs-hero__eyebrow">Visitor safety information · India</p>
      <h1 id="vs-hero-title" className="vs-hero__title">
        Safer beaches. Smarter coastal awareness.
      </h1>
      <p className="vs-hero__lead">
        Choose your state and beach to see modelled sea conditions, a provisional indicator and the safety information
        recorded for that beach. Follow posted warnings and lifeguard guidance.
      </p>
      <div className="vs-hero__row">
        <nav className="vs-quick" aria-label="Jump to a section">
          <a className="vs-chip-link vs-chip-link--strong" href="#beaches">
            Explore beaches
          </a>
          {beach && (
            <>
              <a className="vs-chip-link" href="#conditions">
                Conditions
              </a>
              <a className="vs-chip-link" href="#map">
                Safety map
              </a>
              <a className="vs-chip-link" href="#help">
                Report or get help
              </a>
            </>
          )}
        </nav>
        {beach && (
          <p className="vs-hero__selected">
            Selected: <strong>{beach.name}</strong>, {beach.state}
          </p>
        )}
      </div>
    </OceanBanner>
  );
}
