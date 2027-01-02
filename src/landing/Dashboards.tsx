import {useAuth} from '@clerk/react';
import {useEffect, useId, useRef, useState} from 'react';
import type {UserProfile, UserRole} from '../../shared/access';
import {useResource} from '../tourist/useResource';

const destinations = [
  ['tourist', 'Tourist', 'Beach conditions and safety', '/tourist#conditions'],
  ['fisherman', 'Fisherman', 'Trips and fishing conditions', '/fisherman'],
  ['lifeguard', 'Lifeguard', 'Assigned cases and response', '/lifeguard'],
  ['authority', 'Authority', 'Monitoring and management', '/dashboard'],
] as const;

const drawings = {
  tourist: <><circle cx="16" cy="6" r="3"/><path d="M3 13q2-3 5 0t5 0 5 0 3 0M3 18q2-3 5 0t5 0 5 0 3 0"/></>,
  fisherman: <><circle cx="12" cy="5" r="3"/><path d="M12 8v13M7 11h10M3 14q1 6 9 7 8-1 9-7M3 18v-4l4 1m10 0 4-1v4"/></>,
  lifeguard: <><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m5 5 4 4m6 6 4 4M5 19l4-4m6-6 4-4"/></>,
  authority: <path d="M12 2 3.5 5v6q0 7 8.5 11 8.5-4 8.5-11V5Z M8 12l3 3 5-6"/>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/></>,
  arrow: <path d="m9 6 6 6-6 6"/>,
  down: <path d="m6 9 6 6 6-6"/>,
};

function Icon({name,size=18}:{name:keyof typeof drawings;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{drawings[name]}</svg>;
}

export function DashboardLinks({role}:{role?:UserRole}) {
  return <>{destinations.map(([id,label,description,url])=>{
    const current = role === id;
    const locked = !current && id !== 'tourist';
    return <a key={id} href={url} data-assigned={current}
      aria-label={label+' dashboard. '+description+(current?'. Your role':locked?'. Assigned role required':'')}>
      <span className="bs-dash-icon"><Icon name={id} size={22}/></span>
      <span><strong>{label}</strong><small>{description}</small></span>
      {current ? <span className="bs-dash-tag">Your role</span> : <Icon name={locked?'lock':'arrow'} size={16}/>}
    </a>;
  })}</>;
}

// The profile only decorates links. Each destination independently checks access.
function PersonalLinks({user}:{user:string}) {
  const {state}=useResource<UserProfile>('/api/me',true);
  return <DashboardLinks role={state.kind==='ok' && state.data?.userId===user ? state.data.role : undefined}/>;
}

export function Dashboards({onOpen}:{onOpen:()=>void}) {
  const {isLoaded,isSignedIn,userId,sessionId}=useAuth();
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);

  useEffect(()=>{
    if(!open) return;
    const outside=(event:Event)=>{
      if(event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
    };
  },[open]);

  return <div className="bs-dash">
    <div ref={root}>
      <button className="bs-btn bs-btn--secondary" type="button" ref={trigger} aria-expanded={open}
        aria-controls={id} onClick={()=>{if(!open) onOpen(); setOpen(!open);}}>
        Dashboards <Icon name="down" size={16}/>
      </button>
      <div id={id} className="bs-dash-list" hidden={!open}>
        {open && (isLoaded && isSignedIn && userId ?
          <PersonalLinks key={sessionId ?? userId} user={userId}/> : <DashboardLinks/>)}
      </div>
    </div>
  </div>;
}
