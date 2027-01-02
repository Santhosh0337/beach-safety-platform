import { InboxSignIn } from './InboxSignIn';
const ExerciseInbox=lazy(()=>import('../FieldDesk').then(m=>({default:m.ExerciseInbox})));
import {RoleAccess,type StaffRole} from './RoleAccess';
import {useAuth} from '@clerk/react';
import {isUserRole,type UserProfile,type UserRole} from '../../shared/access';
import {useResource} from './useResource';
import {Skeleton} from '../Skeleton';
import {resolvePanel,workspaces,type Panel} from './workspaces';
import { lazy, Suspense, useEffect, useState } from 'react';
import { getBeach } from '../../shared/geo/beaches';
import { getRegion } from '../../shared/geo/states';
const RegionBeachPicker=lazy(()=>import('../features/geo/RegionBeachPicker').then(m=>({default:m.RegionBeachPicker})));
import { useBeachSelection } from '../features/geo/useBeachSelection';
import { BeachView } from './BeachView';

import { TouristTopBar } from './TouristTopBar';
import { VisitorIcon } from './visitorIcons';
import './visitor.css';

export function TouristPage({requested}:{requested?:StaffRole} = {}) {
  const {isLoaded,isSignedIn,userId,sessionId}=useAuth();
  if (requested && !isLoaded) return <Skeleton label="Checking dashboard access"/>;
  if (isSignedIn && userId) return <Profile key={sessionId ?? userId} user={userId} requested={requested}/>;
  return requested ? <RoleAccess requested={requested}/> : <Workspace/>;
}

function Profile({user,requested}:{user:string;requested?:StaffRole}) {
  const {state,reload}=useResource<UserProfile>('/api/me',true);
  if(state.kind==='loading') return <div className="vs"><TouristTopBar/><Skeleton label="Loading dashboard"/></div>;
  if(state.kind!=='ok'||state.data?.userId!==user||!isUserRole(state.data.role))
    return requested ? <RoleAccess requested={requested} retry={reload}/> : <Workspace retry={reload}/>;
  if (requested && state.data.role !== requested)
    return <RoleAccess requested={requested} account={state.data.role} retry={reload}/>;
  return <Workspace key={state.data.role} account={state.data.role}/>;
}

function Workspace({account,retry}:{account?:UserRole;retry?:()=>void}) {
  const [showSimulated, setShowSimulated] = useState(false);
  const role=account ?? 'tourist';
  const workspace=workspaces[role];
  const [panel,setPanel]=useState(()=>resolvePanel(role,window.location.hash));
  const [inboxLink,setInboxLink]=useState(location.hash==='#notifications');
  const [picker,setPicker]=useState(window.location.hash==='#beaches');
  useEffect(()=>{
    const sync=()=>{
      setInboxLink(location.hash==='#notifications');
      if(location.hash==='#beaches') setPicker(true);
      else if(location.hash!=='#notifications') {
        setPanel(resolvePanel(role,location.hash));
        setShowSimulated(false);
      }
    };
    window.addEventListener('hashchange',sync);
    window.addEventListener('popstate',sync);
    return ()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('popstate',sync);};
  },[role]);
  function select(next:Panel) {
    setInboxLink(false);
    if(next==='alerts') {
      const alerts=document.querySelector<HTMLDetailsElement>('#notifications');
      if(alerts) alerts.open=true;
    } else if(panel==='alerts') document.getElementById('notifications')?.removeAttribute('open');
    setShowSimulated(false);
    setPicker(false);
    setPanel(next);
    if(location.hash!=='#'+next) history.pushState(null,'','#'+next);
  }

  const { selection, chooseState, chooseBeach } = useBeachSelection();

  const beach = selection.beachId ? (getBeach(selection.beachId) ?? null) : null;
  const region = getRegion(selection.stateCode);

  return (
    <div className="vs">
      <a className="vs-skip" href="#main">
        Skip to main content
      </a>
      <TouristTopBar role={account} />

      <div className="vs-emergency" role="note">
        <div className="vs-wrap vs-emergency__in">
          <p className="vs-emergency__text">
            <VisitorIcon name="phone" size={20} />
            <span>
              <strong>Real emergency in India? Call 112.</strong> This hackathon prototype does not contact emergency services,
              police or lifeguards. Its forecast and indicator are not official safety information.
            </span>
          </p>
          <a className="vs-btn vs-btn--sos" href="tel:112">
            Call 112
          </a>
        </div>
      </div>

      <main id="main" className="vs-main vs-wrap" tabIndex={-1}>
        {inboxLink && !account && !retry && <InboxSignIn onDismiss={()=>select(workspace.links[0][0])}/>}
        {retry && <p role="alert">Account role unavailable. <button className="vs-btn" onClick={retry}>Retry profile</button></p>}
        <div className="alai-heading">
          <div><strong>{workspace.title}</strong><h1 className="vs-h2">{beach?.name ?? 'Choose a beach'}</h1>
          <small>{region?.name} · India</small></div>
          {beach && <>
          <span className="alai-source" data-demo={showSimulated||['create','exercises','history'].includes(panel)}>
            <VisitorIcon name={showSimulated?'warning':panel==='conditions'?'wave':'info'} size={18}/>
            {showSimulated?'Simulated map':panel==='conditions'?'Modelled forecast':
             panel==='map'?'Beach map · Check sources':panel==='help'?'Visitor report':
             panel==='info'?'Published notices':panel==='alerts'?'Inbox':
             panel==='exercises' && role==='tourist'?'Reports & simulations':'Simulation only'}
          </span>
          <button className="vs-btn" aria-controls="beaches" aria-expanded={picker}
            onClick={()=>setPicker(!picker)}>Change beach</button>
          </>}
        </div>
        <section id="beaches" hidden={!picker && !!beach} aria-label="Select a beach">
          <div className="vs-card vs-pad-lg">
            {(picker || !beach) && <Suspense fallback={<Skeleton label="Loading beaches"/>}><RegionBeachPicker
              stateCode={selection.stateCode}
              beachId={selection.beachId}
              onStateChange={id=>{setPicker(true);setShowSimulated(false);chooseState(id);}}
              onBeachChange={id=>{chooseBeach(id);setPicker(false);setShowSimulated(false);}}
            /></Suspense>}
          </div>
        </section>

        {beach && <nav className="alai-nav" aria-label={workspace.title}>
          {role==='authority' && <a href="/dashboard">Monitoring dashboard →</a>}
          {workspace.links.map(([key,label])=><button key={key} aria-pressed={panel===key}
            className={key==='create'&&role==='tourist'?'alai-sos':''}
            onClick={()=>select(key)}>
            <VisitorIcon size={18} name={key==='create'&&role==='tourist'?'lifebuoy':key==='history'?'clock':
              key==='map'?'flag':key==='alerts'?'bell':key==='help'?'warning':key==='conditions'?'wave':
              key==='exercises'?'person':'info'}/>{label}</button>)}
        </nav>}
        {showSimulated && <p className="alai-demo" role="status">Simulated zones · Examples only</p>}
        {(account || retry) && <Suspense fallback={<Skeleton label="Loading inbox"/>}><ExerciseInbox priority={panel==='alerts'} choose={(id,track,history)=>{
          chooseBeach(id);
          select(history&&(role==='lifeguard'||role==='fisherman')?'history':track?'exercises':'conditions');
        }}/></Suspense>}
        {beach ? (
          <BeachView role={role} panel={panel} onCreated={()=>select('exercises')} key={beach.id} beach={beach} showSimulated={showSimulated} onToggleSimulated={setShowSimulated} />
        ) : (
          <section className="vs-section" aria-live="polite">
            <div className="vs-empty">
              <p className="vs-empty__title">No beach selected</p>
              <p className="vs-empty__text">
                {region ? `${region.name} has no beach selected.` : 'Choose a state or Union Territory above.'} Pick another state, or
                a beach from the list when one is registered. No forecast or safety information is shown without a beach.
              </p>
            </div>
          </section>
        )}

        <details className="vs-foot"><summary>About these forecasts and simulations</summary><p>
          Prototype limitations: forecasts may be delayed or unavailable; the indicator uses limited modelled evidence and cannot
          detect rip currents or all local hazards. The beach directory is an initial list, not a catalogue of every beach, and a
          listed beach does not have verified safety data. No emergency dispatch or case-management service is provided here.
        </p></details>
      </main>
    </div>
  );
}
