import {Skeleton} from '../../Skeleton';
import { getBeachesForState, type Beach } from '../../../shared/geo/beaches';
import { displayLevel, getZonesForBeach } from '../../../shared/geo/zones';
import { DataBadge } from '../../components/ui/DataBadge';
import type { MarineState } from '../../types/marine';

function formatAge(seconds: number | null): string {
  if (seconds === null) return 'Unknown';
  if (seconds < 90) return '< 2 min';
  if (seconds < 5400) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

interface Kpi {
  label: string;
  value: string;
  sub: string;
  sim?: boolean;
}

/**
 * Key figures for the selected beach. Every tile has a real source (the beach registry, the zone
 * records or the live marine request), or says "Not connected" / "No data". No number is invented.
 */
export function KpiStrip({ beach, marine, showSimulated }: { beach: Beach; marine: MarineState; showSimulated: boolean }) {
  const verified = getZonesForBeach(beach.id, { includeSimulated: false });
  const withDemo = showSimulated ? getZonesForBeach(beach.id, { includeSimulated: true }) : verified;
  const simulatedCount = withDemo.length - verified.length;
  const verifiedHigh = verified.filter((zone) => displayLevel(zone).level === 'red').length;
  const simulatedHigh = withDemo.filter((zone) => zone.source === 'simulated' && displayLevel(zone).level === 'red').length;

  const forecastValue =
    marine.kind === 'ready'
      ? formatAge(marine.response.data.modelAgeSeconds)
      : marine.kind === 'loading'
        ? 'Loading'
        : 'Unavailable';
  const forecastSub =
    marine.kind === 'ready'
      ? marine.response.status === 'stale'
        ? 'STALE modelled forecast'
        : 'Modelled forecast age'
      : marine.kind === 'error'
        ? 'Forecast request failed'
        : 'Modelled forecast age';

  const tiles: Kpi[] = [
    { label: `Beaches in ${beach.state}`, value: String(getBeachesForState(beach.stateCode).length), sub: 'Registered in the directory' },
    { label: 'Forecast age', value: forecastValue, sub: forecastSub },
    {
      label: 'Verified zones',
      value: verified.length > 0 ? String(verified.length) : 'None',
      sub: simulatedCount > 0 ? `+ ${simulatedCount} simulated (demo)` : verified.length > 0 ? 'From verified records' : 'No verified zone data',
      sim: simulatedCount > 0,
    },
    {
      label: 'High-priority zones',
      value: verified.length > 0 ? String(verifiedHigh) : simulatedHigh > 0 ? String(simulatedHigh) : 'No data',
      sub: verified.length > 0 ? 'Verified, shown red' : simulatedHigh > 0 ? 'Simulated demonstration only' : 'Nothing is assumed',
      sim: verified.length === 0 && simulatedHigh > 0,
    },
    { label: 'External alerts', value: 'Not connected', sub: 'Private records are separate' },
  ];

  return (
    <section className="cc-kpis" aria-label="Key figures for the selected beach">
      {tiles.map((tile) => (
        <div key={tile.label} className="cc-kpi">
          <span className="cc-kpi__label">{tile.label}</span>
          <span className="cc-kpi__value">{tile.value==='Loading'?<Skeleton label="Loading forecast age"/>:tile.value}</span>
          <span className="cc-kpi__sub">
            {tile.sim && <DataBadge provenance="simulated" />} {tile.sub}
          </span>
        </div>
      ))}
    </section>
  );
}
