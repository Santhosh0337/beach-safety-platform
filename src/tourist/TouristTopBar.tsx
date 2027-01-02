import type {UserRole} from '../../shared/access';
import '../components/ui/account-role.css';
import { Show, SignInButton, SignUpButton, UserButton } from '@clerk/react';
import { LogoMark } from '../components/ui/icons';
import { ThemeSelector } from '../components/ui/ThemeSelector';

export function TouristTopBar({role}:{role?:UserRole}) {
  return (
    <header className="vs-topbar">
      <div className="vs-wrap vs-topbar__in">
        <div className="vs-topbar__left">
          <a className="vs-brand" href="/" aria-label="Alai, home page">
            <LogoMark />
            <span className="vs-brand__text">
              <span className="vs-brand__name">Alai</span>
              <span className="vs-brand__sub">{role==='fisherman'?'Fishing':role==='lifeguard'?'Lifeguard':role==='authority'?'Authority':'Visitor safety'} · India</span>
            </span>
          </a>
          <span className="vs-tag">Prototype</span>
          <a className="vs-link" href="/">
            Home
          </a>

          <a className="vs-link" href="/dashboard">
            Authority dashboard
          </a>
        </div>

        <div className="vs-topbar__right">
          <ThemeSelector />
          <div className="vs-auth" role="group" aria-label="Account">
            <Show when="signed-out">
              <SignInButton>
                <button type="button" className="vs-btn vs-btn--primary">
                  Sign in
                </button>
              </SignInButton>
              <SignUpButton>
                <button type="button" className="vs-btn">
                  Sign up
                </button>
              </SignUpButton>
            </Show>
            <Show when="signed-in">
              <span id="alai-bell-slot" />
              {role && <span className="alai-account-role">{role[0].toUpperCase()+role.slice(1)}</span>}
              <UserButton />
            </Show>
          </div>
        </div>
      </div>
    </header>
  );
}
