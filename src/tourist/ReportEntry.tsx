import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Show, SignInButton, useAuth } from '@clerk/react';
import { API_BASE_URL } from '../lib/apiBase';
import { VisitorIcon } from './visitorIcons';

const CATEGORIES: readonly { value: string; label: string }[] = [
  { value: 'rip-current', label: 'Rip current' },
  { value: 'rough-waves', label: 'Rough waves' },
  { value: 'injured-person', label: 'Injured person' },
  { value: 'unsafe-area', label: 'Unsafe area' },
  { value: 'other', label: 'Other' },
];

type State =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'success'; status: string }
  | { kind: 'error'; message: string; fields: Record<string, string> };

/**
 * Hazard-report entry point. It uses the existing POST /api/reports route, which requires sign-in and
 * validates every field on the server. A report is recorded as unverified; nothing is sent to
 * emergency services.
 */
export function ReportEntry({ beachId, beachName }: { beachId: string; beachName: string }) {
  const { getToken } = useAuth();
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const categoryId = useId();
  const descriptionId = useId();
  const busy = state.kind === 'submitting';
  const fields = state.kind === 'error' ? state.fields : {};

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = description.trim();
    const local: Record<string, string> = {};
    if (!category) local.category = 'Choose a category.';
    if (text.length < 10 || text.length > 1000) local.description = 'Describe the hazard in 10 to 1000 characters.';
    if (Object.keys(local).length > 0) {
      setState({ kind: 'error', message: 'Please check the highlighted fields. Nothing has been sent.', fields: local });
      return;
    }
    if (!API_BASE_URL) {
      setState({ kind: 'error', message: 'The API address is not configured, so nothing was sent.', fields: {} });
      return;
    }

    setState({ kind: 'submitting' });
    try {
      const token = await getToken();
      if (!token) throw new Error('no token');
      const response = await fetch(`${API_BASE_URL}/api/reports`, {
        method: 'POST',
        signal: AbortSignal.timeout(22000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ beachId, category, description: text }),
      });
      const body = (await response.json().catch(() => null)) as {
        report?: { status?: string };
        fields?: Record<string, string>;
        message?: string;
      } | null;
      if (response.ok && body?.report) {
        setState({ kind: 'success', status: body.report.status ?? 'submitted' });
        window.dispatchEvent(new Event('alai-desk'));
        window.dispatchEvent(new Event('alai-inbox'));
        setCategory('');
        setDescription('');
        return;
      }
      setState({
        kind: 'error',
        message: response.status===401 ? 'Sign in again to submit your report.' :
          response.status===429 ? 'Too many reports. Wait a minute before trying again.' :
          body?.message ?? `The report was not recorded (HTTP ${response.status}).`,
        fields: body?.fields ?? {},
      });
    } catch {
      setState({ kind: 'error', message: 'Delivery could not be confirmed. Check My requests before submitting again.', fields: {} });
    }
  };

  return (
    <div className="vs-form-card">
      <h3 className="vs-panel__title">Report a hazard · {beachName}</h3>
      <p className="vs-hint">
        This form is not for emergencies. If someone is in danger, call <strong>112</strong> now. Reports are recorded as{' '}
        <strong>unverified</strong>, kept separate from verified hazards, and are not forwarded to emergency services.
      </p>

      <Show when="signed-out">
        <div className="vs-gate">
          <p className="vs-gate__title">Sign in to send a report</p>
          <SignInButton>
            <button type="button" className="vs-btn vs-btn--primary">
              Sign in
            </button>
          </SignInButton>
        </div>
      </Show>

      <Show when="signed-in">
        <form className="vs-form" onSubmit={(event) => void submit(event)} noValidate>
          <div className="vs-field">
            <label className="vs-field__label" htmlFor={categoryId}>
              What kind of hazard is it?
            </label>
            <select
              id={categoryId}
              className="vs-input"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-invalid={Boolean(fields.category)}
              disabled={busy}
            >
              <option value="">Select a category…</option>
              {CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {fields.category && <p className="vs-error">{fields.category}</p>}
          </div>
          <div className="vs-field">
            <label className="vs-field__label" htmlFor={descriptionId}>
              What did you see?
            </label>
            <textarea
              id={descriptionId}
              className="vs-input"
              rows={4}
              value={description}
              maxLength={1000}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={Boolean(fields.description)}
              disabled={busy}
            />
            <p className="vs-hint">{description.trim().length}/1000 characters. Please do not include personal details.</p>
            {fields.description && <p className="vs-error">{fields.description}</p>}
          </div>
          <div>
            <button type="submit" className="vs-btn vs-btn--primary" disabled={busy}>
              {busy ? 'Sending…' : 'Submit hazard report'}
            </button>
          </div>

          {state.kind === 'success' && (
            <div className="vs-result vs-result--ok" role="status">
              <p className="vs-result__title">Recorded by this prototype</p>
              <p>
                Your report was recorded with status “{state.status.replace(/[-_]/g,' ')}”. It is unverified and has not been reviewed by any
                authority. It was not forwarded to emergency services.
              </p>
            </div>
          )}
          {state.kind === 'error' && (
            <div className="vs-result vs-result--error" role="alert">
              <p className="vs-result__title">Not recorded</p>
              <p>{state.message}</p>
            </div>
          )}
        </form>
      </Show>

      <p className="vs-hint">
        <VisitorIcon name="info" size={16} /> Photo uploads are not available. Nothing is uploaded.
      </p>
    </div>
  );
}
