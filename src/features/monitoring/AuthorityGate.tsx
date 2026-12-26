import type { ReactNode } from 'react';
import { SignInButton, useAuth } from '@clerk/react';
import { resolveUserAccess, type UserProfile } from '../../../shared/access';
import { getRegion } from '../../../shared/geo/states';
import { AppShell } from '../../components/layout/AppShell';
import { LogoMark } from '../../components/ui/icons';
import type { HealthState } from '../../hooks/useApiHealth';
import { useResource } from '../../tourist/useResource';
import { MonitoringPage } from './MonitoringPage';

function AccessMessage({ health, title, message, action }: {
  health: HealthState; title: string; message: string; action?: ReactNode;
}) {
  return (
    <AppShell health={health} showRail={false}>
      <section className="cc-access-card" aria-labelledby="authority-access-title">
        <div className="cc-access-mark"><LogoMark /></div>
        <div role="status">
          <h1 id="authority-access-title">{title}</h1>
          <p>{message}</p>
        </div>
        <div className="cc-access-actions">
          {action}
          <a className="ds-btn" href="/tourist">Visitor safety</a>
        </div>
      </section>
    </AppShell>
  );
}

function SessionDashboard({ health, userId }: { health: HealthState; userId: string }) {
  const { state, reload } = useResource<UserProfile>('/api/me', true);
  const retry = <button className="ds-btn ds-btn--primary" type="button" onClick={reload}>Check access again</button>;
  if (state.kind === 'loading') {
    return <AccessMessage health={health} title="Checking access" message="Verifying your assigned role with the server." />;
  }
  if (state.kind !== 'ok' || state.data?.userId !== userId) {
    return <AccessMessage health={health} title="Access could not be verified" message="Your account could not be verified. No private monitoring data is shown." action={retry} />;
  }
  const access = resolveUserAccess(state.data.role, state.data.authorityScope);
  if (access.role !== 'authority' || !access.authorityScope) {
    return <AccessMessage health={health} title="Authority access required" message="An administrator must assign your authority role and region before you can access this dashboard. Signing up does not grant authority access." action={retry} />;
  }
  const scope = access.authorityScope === 'national'
    ? 'National'
    : access.authorityScope.map((code) => getRegion(code)?.name ?? code).join(', ');
  return (
    <AppShell health={health}>
      <section className="cc-access-strip" aria-label="Assigned access">
        <div className="cc-access-strip__info">
          <span className="cc-access-strip__scope"><strong>Authority access</strong><span className="ds-badge ds-badge--sea">{scope}</span></span>
          <p>Private reports are restricted to your assignment. Public forecasts are available for every region.</p>
        </div>
        <button className="ds-btn cc-access-strip__refresh" type="button" onClick={reload}>Check access again</button>
      </section>
      <MonitoringPage health={health} access={access} />
    </AppShell>
  );
}

export function AuthorityGate({ health }: { health: HealthState }) {
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
  if (!isLoaded) return <AccessMessage health={health} title="Checking session" message="Please wait." />;
  if (!isSignedIn || !userId || !sessionId) {
    return <AccessMessage health={health} title="Sign in to authority monitoring" message="Only accounts with an assigned authority role and region can access private monitoring." action={
      <SignInButton><button className="ds-btn ds-btn--primary" type="button">Sign in</button></SignInButton>
    } />;
  }
  // Unmount all private content when the signed-in identity or session changes.
  return <SessionDashboard key={userId + ':' + sessionId} health={health} userId={userId} />;
}
