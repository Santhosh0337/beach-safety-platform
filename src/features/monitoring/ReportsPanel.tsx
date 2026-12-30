import {Skeleton} from '../../Skeleton';
import { Review } from '../../FieldDesk';
import type { Beach } from '../../../shared/geo/beaches';
import { formatDateTime } from '../../tourist/format';
import { useResource } from '../../tourist/useResource';

interface ReportRow {
  id: string;
  beachId: string;
  category: string;
  description: string;
  status: string;
  verified: boolean;
  createdAt: string;
}

/**
 * Recent visitor hazard reports for the selected beach, read from the existing GET /api/reports.
 * That route returns data only to accounts holding the authority role: the server decides, and this
 * panel only shows what it is given. Reports have no map position, so none are drawn on the map.
 */
export function ReportsPanel({ beach, allowed }: { beach: Beach; allowed: boolean }) {
  if (!allowed) return (
    <section className="cc-panel" aria-label="Recent reports">
      <div className="cc-empty" role="status">
        <p className="cc-empty__title">Outside your assigned region</p>
        <p className="cc-empty__text">Private reports for this beach are not available to your account.</p>
      </div>
    </section>
  );
  return <AssignedReports key={beach.id} beach={beach} />;
}

function AssignedReports({ beach }: { beach: Beach }) {
  const { state, reload } = useResource<{ reports: ReportRow[] }>(`/api/reports?beachId=${encodeURIComponent(beach.id)}`, true);

  const rows = state.kind === 'ok' ? state.data.reports.filter((report) => report.beachId === beach.id) : [];
  const forbidden = state.kind === 'error' && state.body?.error === 'Forbidden';

  return (
    <section className="cc-panel" aria-labelledby="reports-heading">
      <header className="cc-panel__head">
        <div className="cc-panel__titles">
          <h2 id="reports-heading" className="cc-panel__title">
            Recent reports
          </h2>
          <span className="cc-panel__meta">{beach.name}</span>
        </div>
        <span className="cc-badge cc-badge--authority-entered">Visitor submissions</span>
      </header>

      {state.kind === 'loading' && <p className="cc-panel__note"><Skeleton label="Loading…"/></p>}

      {forbidden && (
        <div className="cc-empty" role="status">
          <p className="cc-empty__title">Access denied</p>
          <p className="cc-empty__text">
            Your role or regional assignment does not permit access. This is enforced by the server.
          </p>
        </div>
      )}

      {state.kind === 'error' && !forbidden && (
        <div className="cc-empty" role="alert">
          <p className="cc-empty__title">Reports unavailable</p>
          <p className="cc-empty__text">{state.message} Sign in with an authority account to see reports.</p>
          <button type="button" className="cc-btn" onClick={reload}>
            Retry
          </button>
        </div>
      )}

      {state.kind === 'ok' && rows.length === 0 && (
        <div className="cc-empty">
          <p className="cc-empty__title">No reports for this beach</p>
          <p className="cc-empty__text">No reports are recorded for {beach.name}. This is not evidence that nothing has happened.</p>
        </div>
      )}

      {rows.length > 0 && (
        <ul className="cc-rows">
          {rows.map((report) => (
            <li key={report.id} className="cc-row">
              <span className="cc-row__main">
                <span className="cc-row__title">
                  {report.category.replace(/[-_]/g,' ')} <span className="op-tag" data-stage={report.status}>{report.status.replaceAll('-',' ')}</span>
                  {!report.verified && report.status!=='rejected' && ' · unverified'}
                </span>
                <span className="cc-row__text">{report.description}</span>
                <span className="cc-mono">{formatDateTime(report.createdAt)}</span>
              </span>
              <Review kind="report" id={report.id} status={report.status} reload={reload}/>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
