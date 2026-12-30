import type { Beach } from '../../shared/geo/beaches';
import { getZonesForBeach } from '../../shared/geo/zones';

/** What is known about the selected beach, and, just as important, what is not. */
export function BeachOverview({ beach }: { beach: Beach }) {
  const hasZones = getZonesForBeach(beach.id, { includeSimulated: false }).length > 0;
  return (
    <div className="vs-card">
      <div className="vs-overview">
        <dl className="vs-overview__facts">
          <div>
            <dt>Location</dt>
            <dd>
              {beach.city && beach.city !== beach.district ? `${beach.city}, ` : ''}
              {beach.district}, {beach.state}
              {beach.unionTerritory ? ' (Union Territory)' : ''}
            </dd>
          </div>
          <div>
            <dt>Coordinates</dt>
            <dd className="vs-mono">
              {beach.lat.toFixed(4)}° N · {beach.lng.toFixed(4)}° E
            </dd>
          </div>
          <div>
            <dt>Water body</dt>
            <dd>{beach.waterBody}</dd>
          </div>
          <div>
            <dt>Location accuracy</dt>
            <dd>{beach.locationAccuracy === 'verified' ? 'Verified' : 'Approximate reference point'}</dd>
          </div>
        </dl>
        <ul className="vs-overview__status" aria-label="Data coverage for this beach">
          <li>
            <span className="vs-badge vs-badge--verified">{beach.marineDataSupported ? 'Configured' : 'Unavailable'}</span>
            Marine forecast
          </li>
          <li>
            <span className="vs-badge">{hasZones ? 'Available' : 'None verified'}</span>
            Safety zones
          </li>
          <li>
            <span className="vs-badge">See local notices</span>
            Hazards, advisories, facilities
          </li>
        </ul>
      </div>
      <p className="vs-hint vs-pad">
        This beach is listed in the national directory. A directory entry does not mean it has verified safety data, and the
        absence of data is never a sign of safety.
      </p>
    </div>
  );
}
