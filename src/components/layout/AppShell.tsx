import type { ReactNode } from 'react';
import type { HealthState } from '../../hooks/useApiHealth';
import { NavIcon } from '../ui/icons';
import type { NavIconName } from '../ui/icons';
import { TopBar } from './TopBar';

type NavItem = {
  name: NavIconName;
  label: string;

};

const NAV_ITEMS: readonly NavItem[] = [
  { name: 'monitoring', label: 'Monitoring' },
  { name: 'incidents', label: 'Incidents' },
  { name: 'advisories', label: 'Advisories' },
  { name: 'analytics', label: 'Analytics' },
  { name: 'settings', label: 'Settings' },
];

export function AppShell({ health, children, showRail = true }: { health: HealthState; children: ReactNode; showRail?: boolean }) {
  return (
    <div className="cc-shell">
      <a className="cc-skip" href="#main">
        Skip to main content
      </a>

      <TopBar health={health} accessGate={!showRail} />

      <div className={showRail ? "cc-body" : "cc-body cc-body--access"}>
        {showRail && <nav className="cc-rail" aria-label="Dashboard sections">
          <ul className="cc-rail__list">
            {NAV_ITEMS.map((item) => (
              <li key={item.name}>
                <button type="button" className="cc-rail__item" onClick={() => {
                  window.dispatchEvent(new CustomEvent('alai-section',{detail:item.name}));
                  requestAnimationFrame(()=>{
                  const target = document.getElementById('desk-'+item.name) ?? document.getElementById('region-heading');
                  target?.focus({preventScroll:true});
                  target?.scrollIntoView({block:'start'});
                  });
                }}>
                  <NavIcon name={item.name} />
                  <span className="cc-rail__label">{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>}

        <main id="main" className={showRail ? "cc-content" : "cc-content cc-content--access"} tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
