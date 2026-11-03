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
export function ReportsPanel({ beach }: { beach: Beach }) {
  const { state, reload } = useResource<{ reports: ReportRow[] }>('/api/reports', true);

  const rows = state.kind === 'ok' ? state.data.reports.filter((report) => report.beachId === beach.id).slice(0, 8) : [];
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
        <span className="cc-badge cc-badge--authority-entered">Unverified visitor reports</span>
      </header>

      {state.kind === 'loading' && <p className="cc-panel__note">Loading…</p>}

      {forbidden && (
        <div className="cc-empty" role="status">
          <p className="cc-empty__title">Authority role required</p>
          <p className="cc-empty__text">
            Reports are returned only to accounts with the authority role. This is enforced by the server, not by this page.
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
                  {report.category} · {report.status}
                  {report.verified ? ' · verified' : ' · unverified'}
                </span>
                <span className="cc-row__text">{report.description}</span>
                <span className="cc-mono">{formatDateTime(report.createdAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
