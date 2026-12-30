import {Skeleton} from '../../Skeleton';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@clerk/react';
import { Review } from '../../FieldDesk';
import type { Beach } from '../../../shared/geo/beaches';
import {
  HAZARD_CATEGORIES, HAZARD_SEVERITIES, MAX_REVIEW_DAYS, hazardDisplayStatus, validateHazardInput,
  type HazardAction, type HazardList, type HazardRecord,
} from '../../../shared/hazards';
import { API_BASE_URL } from '../../lib/apiBase';
import { useResource } from '../../tourist/useResource';

const STATE_LABEL = { draft: 'Draft · unverified', verified: 'Verified by assigned account', resolved: 'Resolved / closed', expired: 'Review expired' };
const dateLabel = (value: string) => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST';

const headings = { hazard: 'Hazard registry', incident: 'Incident log', advisory: 'Internal advisories' };
export type Kind = keyof typeof headings;
function Registry({ beach, kind }: { beach: Beach; kind: Kind }) {
  const endpoint = '/api/registries?kind=' + kind;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const { getToken } = useAuth();
  const { state, reload } = useResource<HazardList>(`${endpoint}&beachId=${encodeURIComponent(beach.id)}`, true);
  const [showForm, setShowForm] = useState(false);
  const [pending, setPending] = useState<{ record: HazardRecord; action: HazardAction } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [now, setNow] = useState(Date.now);
  const lock = useRef(false);
  const reasonId = useId();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const available = state.kind === 'ok';

  async function mutate(method: 'POST' | 'PATCH', body: unknown) {
    if (lock.current || !available) return;
    lock.current = true; setBusy(true); setNotice(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in again before making changes.');
      const response = await fetch(`${API_BASE_URL ?? ''}${endpoint}`, {
        method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const details = await response.json().catch(() => null);
        throw new Error(typeof details?.error === 'string' ? details.error : 'Registry request failed.');
      }
      setNotice({ error: false, text: method === 'POST' ? 'Draft saved.' : 'Record updated.' });
      setShowForm(false); setPending(null); reload();
    } catch (error) {
      setNotice({ error: true, text: (error instanceof Error ? error.message : 'Request failed.') + ' Check the refreshed registry before retrying.' });
      setPending(null); setShowForm(false);
      // Refresh because a stale revision or revoked permission must not be reused silently.
      reload();
    } finally { lock.current = false; setBusy(false); }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    function utc(name: string) {
      const date = new Date(String(data.get(name) ?? ''));
      return Number.isFinite(date.getTime()) ? date.toISOString() : '';
    }
    const candidate = { ...Object.fromEntries(data), beachId: beach.id, observedAt: utc('observedAt'), expiresAt: utc('expiresAt') };
    const validated = validateHazardInput(candidate, Date.now());
    if (!validated.ok) { setNotice({ error: true, text: validated.message }); return; }
    void mutate('POST', validated.value);
  }

  function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) return;
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (reason.length < 10) { setNotice({ error: true, text: 'Enter a reason of at least 10 characters.' }); return; }
    void mutate('PATCH', { id: pending.record.id, version: pending.record.version, action: pending.action, reason });
  }

  const records = available ? state.data.hazards : [];
  const clock = available ? Math.max(now, Date.parse(state.data.asOf)) : now;
  const visible = records.filter(row => (!filter || filter === hazardDisplayStatus(row, clock))
    && [row.title,row.description,row.evidenceReference,row.evidenceSource].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="cc-panel cc-hazard-registry" aria-labelledby={kind+"-heading"}>
      <header className="cc-panel__head">
        <div className="cc-panel__titles">
          <h2 id={kind+"-heading"} className="cc-panel__title">{headings[kind]}</h2>
          <span className="cc-panel__meta">{beach.name} · Private prototype records</span>
        </div>
        <div className="cc-hazard-actions">
          <button className="ds-btn" type="button" onClick={reload} disabled={busy || state.kind === 'loading'}>Refresh</button>
          <button className="ds-btn ds-btn--primary" type="button" disabled={!available || busy}
            onClick={() => { setShowForm(value => !value); setPending(null); setNotice(null); }}>{showForm ? 'Cancel draft' : 'New ' + kind}</button>
        </div>
      </header>
      <div className="cc-hazard-body">
        {kind==='hazard'&&<p className="ds-hint">Private records do not trigger dispatch, public alerts or changes to visitor risk ratings. An empty registry does not mean a beach is safe.</p>}
        {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'cc-hazard-error' : 'cc-hazard-notice'}>{notice.text}</p>}
        {state.kind === 'loading' && <p role="status"><Skeleton label="Loading registry…"/></p>}
        {state.kind === 'error' && <p role="alert">Registry unavailable: {state.message}. Refresh to try again.</p>}
        {available && showForm && (
          <form className="cc-hazard-form" onSubmit={create}>
            <h3>Create {kind} draft</h3>
            <p className="ds-hint">Record evidence, not assumptions. Do not include personal details. Date inputs use your device's local time; saved records display IST.</p>
            <fieldset disabled={busy} className="cc-hazard-fields">
              <label>{kind === 'hazard' ? 'Hazard' : kind === 'incident' ? 'Incident' : 'Advisory'} title<input className="ds-input" name="title" minLength={5} maxLength={100} required /></label>
              <label>Category<select className="ds-input" name="category" defaultValue="" required><option value="" disabled>Select category</option>{Object.entries(HAZARD_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
              <label>Reported severity<select className="ds-input" name="severity" defaultValue="" required><option value="" disabled>Select severity</option>{HAZARD_SEVERITIES.map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></label>
              <label>Observed at<input className="ds-input" type="datetime-local" name="observedAt" required /></label>
              <label>Review expiry (within {MAX_REVIEW_DAYS} days of observation)<input className="ds-input" type="datetime-local" name="expiresAt" required /></label>
              <label>Evidence source<input className="ds-input" name="evidenceSource" placeholder="Named organisation or inspection source" minLength={3} maxLength={120} required /></label>
              <label className="cc-hazard-wide">Evidence reference<input className="ds-input" name="evidenceReference" placeholder="Document reference or inspection log ID" minLength={5} maxLength={500} required /></label>
              <label className="cc-hazard-wide">{kind === 'incident' ? 'Incident and response taken' : kind === 'advisory' ? 'Internal guidance and intended audience' : 'Description'}<textarea className="ds-input" name="description" rows={3} minLength={15} maxLength={1000} required /></label>
              <div className="cc-hazard-wide"><button className="ds-btn ds-btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button></div>
            </fieldset>
          </form>
        )}
        {available && state.data.hazards.length === 0 && <div className="cc-empty"><p className="cc-empty__title">No {kind} records</p><p className="cc-empty__text">No records for this beach have been entered in the private registry.</p></div>}
        {available && state.data.truncated && <p role="status">Showing the latest 100 records only; this is not a complete registry.</p>}
        {available && state.data.hazards.length > 0 && (
          <>
          <div className="cc-hazard-actions">
            <input className="ds-input" type="search" aria-label={'Search '+kind+' records'} placeholder="Search titles, descriptions or evidence" value={query} onChange={e=>setQuery(e.target.value)} />
            <select className="ds-input" aria-label={kind+' status'} value={filter} onChange={e=>setFilter(e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(STATE_LABEL).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <p role="status">{visible.length} of {records.length} loaded records</p>
          <ul className="cc-hazard-list">
            {visible.map(record => {
              const status = hazardDisplayStatus(record, Math.max(now, Date.parse(state.data.asOf)));
              const selected = pending?.record.id === record.id;
              return <li key={record.id} className="cc-hazard-record">
                <div className="cc-hazard-record__head">
                  <div><h3>{record.title}</h3><p className="ds-hint">{HAZARD_CATEGORIES[record.category]} · Severity: {record.severity}</p></div>
                  <span className="ds-badge">{STATE_LABEL[status]}</span>
                </div>
                <p>{record.description}</p>
                {kind==='advisory' && <Review kind="advisory" id={record.id} status={status} reload={reload}/>}
                <dl className="cc-hazard-meta">
                  <div><dt>Evidence source</dt><dd>{record.evidenceSource}</dd></div>
                  <div><dt>Reference</dt><dd>{record.evidenceReference}</dd></div>
                  <div><dt>Observed</dt><dd>{dateLabel(record.observedAt)}</dd></div>
                  <div><dt>Review expiry</dt><dd>{dateLabel(record.expiresAt)}</dd></div>
                  <div><dt>Created</dt><dd>{dateLabel(record.createdAt)}</dd></div>
                  <div><dt>Updated</dt><dd>{dateLabel(record.updatedAt)}</dd></div>
                </dl>
                <details><summary>Record history</summary><ul>{record.history.map((entry, i) => <li key={i}>{entry.action} · {dateLabel(entry.at)} — {entry.reason}</li>)}</ul></details>
                {record.status !== 'resolved' && <div className="cc-hazard-actions">
                  {status === 'draft' && <button type="button" className="ds-btn" disabled={busy} onClick={() => { setPending({ record, action: 'verify' }); setShowForm(false); }}>Review and verify</button>}
                  <button type="button" className="ds-btn" disabled={busy} onClick={() => { setPending({ record, action: 'resolve' }); setShowForm(false); }}>{record.status === 'draft' ? 'Close draft' : 'Resolve record'}</button>
                </div>}
                {selected && pending && <form className="cc-hazard-form" onSubmit={change}>
                  <label htmlFor={reasonId}>{pending.action === 'verify' ? 'Verification basis' : 'Reason for closure'}</label>
                  <textarea className="ds-input" id={reasonId} name="reason" required minLength={10} maxLength={500} rows={2} disabled={busy} />
                  <p className="ds-hint">{pending.action === 'verify' ? 'Confirm you have reviewed the cited evidence. This is not independent verification or an official warning.' : 'Closing this record does not certify that the beach is safe.'}</p>
                  <div className="cc-hazard-actions"><button type="submit" className="ds-btn ds-btn--primary" disabled={busy}>{pending.action === 'verify' ? 'Confirm verification' : 'Confirm closure'}</button><button type="button" className="ds-btn" disabled={busy} onClick={() => setPending(null)}>Cancel</button></div>
                </form>}
              </li>;
            })}
          </ul></>
        )}
      </div>
    </section>
  );
}

export function HazardRegistryPanel({ beach, allowed, simulated, kind = 'hazard' }: { kind?: Kind; beach: Beach; allowed: boolean; simulated: boolean }) {
  if (!allowed || simulated) return (
    <section className="cc-panel" aria-label={headings[kind]}>
      <header className="cc-panel__head"><h2 className="cc-panel__title">{headings[kind]}</h2></header>
      <div className="cc-empty"><p className="cc-empty__title">{!allowed ? 'Outside your assigned region' : 'Registry paused in demonstration mode'}</p>
        <p className="cc-empty__text">{!allowed ? 'Private records are not available to your account.' : 'Switch off demo data to manage real private records. Demo data never creates registry entries.'}</p></div>
    </section>
  );
  return <Registry key={kind+beach.id} beach={beach} kind={kind} />;
}
