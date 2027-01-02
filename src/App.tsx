import { lazy, Suspense, useEffect, useState } from 'react';
import './styles/dashboard.css';
import './styles/shared.css';
import {Skeleton} from './Skeleton';
import './styles/workspaces.css';
import { useApiHealth } from './hooks/useApiHealth';
const LandingPage=lazy(()=>import('./landing/LandingPage'));
const TouristPage=lazy(()=>import('./tourist/TouristPage').then(m=>({default:m.TouristPage})));
const AuthorityGate=lazy(()=>import('./features/monitoring/AuthorityGate').then(m=>({default:m.AuthorityGate})));

function getCurrentPath() {
  return window.location.pathname.replace(/\/+$/, '') || '/';
}

export default function App() {
  const [path, setPath] = useState(getCurrentPath);


  useEffect(() => {
    const handlePopState = () => setPath(getCurrentPath());

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    // Support navigation between the landing page, visitor UI, and dashboard.
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;

      const link = target.closest('a');
      if (
        !link ||
        link.target === '_blank' ||
        link.origin !== window.location.origin
      ) {
        return;
      }

      const nextPath = link.pathname.replace(/\/+$/, '') || '/';

      if (
        nextPath !== '/' &&
        nextPath !== '/dashboard' &&
        nextPath !== '/fisherman' &&
        nextPath !== '/lifeguard' &&
        nextPath !== '/tourist'
      ) {
        return;
      }

      // Leave in-page anchors to the browser.
      if (nextPath === getCurrentPath() && link.hash) return;

      event.preventDefault();

      if (nextPath !== getCurrentPath()) {
        window.history.pushState({}, '', nextPath + link.hash);
        setPath(nextPath);
      } else {
        window.scrollTo(0, 0);
      }
    };

    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, []);

  // Scroll to the requested anchor or the top after navigation.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const anchor = id ? document.getElementById(id) : null;

    if (anchor) {
      anchor.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [path]);

  useEffect(() => {
    document.title =
      path === '/fisherman' ? 'Fisherman dashboard · Alai' :
      path === '/lifeguard' ? 'Lifeguard dashboard · Alai' :
      path === '/dashboard'
        ? 'Authority dashboard · Alai'
        : path === '/tourist'
          ? 'Beach Conditions · Alai'
          : 'Alai · Coastal Safety Intelligence';
  }, [path]);

  const requested = path === '/fisherman' ? 'fisherman' : path === '/lifeguard' ? 'lifeguard' : undefined;
  if (requested || path === '/tourist') {
    return <Suspense fallback={<Skeleton label="Opening beach dashboard"/>}><TouristPage key={path} requested={requested} /></Suspense>;
  }

  if (path !== '/dashboard') {
    return (
      <Suspense fallback={<Skeleton label="Opening Alai"/>}>
        <LandingPage />
      </Suspense>
    );
  }

  return <MonitoringRoute/>;
}

function MonitoringRoute(){
  const health=useApiHealth();
  return <Suspense fallback={<Skeleton label="Opening monitoring"/>}><AuthorityGate health={health} /></Suspense>;
}
