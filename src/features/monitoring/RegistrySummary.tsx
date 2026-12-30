import {Skeleton} from '../../Skeleton';
import { hazardDisplayStatus, type HazardList } from '../../../shared/hazards';
import { useResource } from '../../tourist/useResource';
import type { Kind } from './HazardRegistryPanel';

function SummaryRow({ kind, beachId }: { kind: Kind; beachId: string }) {
  const { state } = useResource<HazardList>('/api/registries?kind='+kind+'&beachId='+encodeURIComponent(beachId), true);
  if (state.kind !== 'ok') return <tr><th>{kind}</th><td colSpan={5}>{state.kind === 'loading' ? <Skeleton label="Loading…"/> : 'Unavailable'}</td></tr>;
  const { hazards, asOf, truncated } = state.data;
  const totals = { draft: 0, verified: 0, expired: 0, resolved: 0 };
  for (const row of hazards) totals[hazardDisplayStatus(row, Date.parse(asOf))]++;
  return <tr><th scope="row">{kind}{truncated && ' (latest 100)'}</th>
    <td>{totals.draft}</td><td>{totals.verified}</td><td>{totals.expired}</td><td>{totals.resolved}</td>
    <td>{new Date(asOf).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST</td></tr>;
}

export function RegistrySummary({ beachId }: { beachId: string }) {
  return <div style={{overflowX:'auto'}}><table className="cc-summary">
    <thead><tr><th>Registry</th><th>Draft</th><th>Verified</th><th>Expired</th><th>Closed</th><th>Snapshot</th></tr></thead>
    <tbody>{(['hazard','incident','advisory'] as const).map(kind => <SummaryRow key={kind} kind={kind} beachId={beachId}/>)}</tbody>
  </table></div>;
}
