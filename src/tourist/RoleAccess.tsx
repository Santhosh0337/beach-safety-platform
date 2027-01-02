import { SignInButton } from '@clerk/react';
import type { UserRole } from '../../shared/access';
import { TouristTopBar } from './TouristTopBar';

export type StaffRole = 'fisherman' | 'lifeguard';
const names = { fisherman: 'Fisherman', lifeguard: 'Lifeguard', tourist: 'Tourist', authority: 'Authority' };

type Props = { requested: StaffRole; account?: UserRole; retry?: () => void };

export function RoleAccess({ requested, account, retry }: Props) {
  const label = names[requested];
  const own = account === 'authority' ? '/dashboard' : account ? '/' + account : '/tourist';
  return <div className="vs">
    <TouristTopBar role={account}/>
    <main className="vs-main vs-wrap" id="main">
      <section className="vs-card vs-pad-lg alai-access" aria-labelledby="access-title">
        <strong>{label} dashboard</strong>
        <h1 id="access-title" className="vs-h2">
          {account ? `${label} access required` : retry ? 'We couldn’t verify your role' : `Sign in to the ${label} dashboard`}
        </h1>
        {account ? <p>Your account has the <strong>{names[account]}</strong> role. You don’t have access to the {label} dashboard.
          If you need this role, contact an administrator.</p> :
          <p>{retry ? 'Check your connection and try again.' : `Use an account with the ${label} role assigned by an administrator.`}</p>}
        <div className="alai-nav">
          {retry ? <button onClick={retry}>{account ? 'Check access again' : 'Retry'}</button> :
            <SignInButton mode="modal" forceRedirectUrl={'/' + requested}>
              <button className="vs-btn vs-btn--primary">Sign in as {label}</button>
            </SignInButton>}
          <a href={own}>{account ? 'Open my dashboard' : 'Visitor safety'}</a>
          <a href="/#roles">View all roles</a>
        </div>
      </section>
    </main>
  </div>;
}
