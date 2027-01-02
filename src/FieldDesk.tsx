import {Skeleton} from './Skeleton';
import {formatDateTime as date} from './tourist/format';
import { useAuth, SignInButton } from '@clerk/react';
import { useState, type FormEvent } from 'react';
import { landmarks, observations, type Desk } from '../shared/field';
import { useResource } from './tourist/useResource';
import { getBeach } from '../shared/geo/beaches';
import './styles/operations.css';
import { Notifications } from './Notifications';
import { useWrite } from './useWrite';



const title=(s:string)=>s==='sos'?'SOS':s.charAt(0).toUpperCase()+s.slice(1).replace(/[-_]/g,' ');
type Guard={id:string;label:string};
function Roster({guards}:{guards:Guard[]}){
  const [query,setQuery]=useState('');
  const choices=guards.filter(g=>g.label.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="roster">
    <label>Find a lifeguard<input type="search" className="ds-input" value={query}
      placeholder="Staff label or account ending" onChange={e=>setQuery(e.target.value)}/></label>
    <label>Registered lifeguards<select key={query} name="guardId" className="ds-input" required defaultValue="">
      <option value="">{choices.length?'Choose lifeguard ('+choices.length+')':'No matches'}</option>
      {choices.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}
    </select></label>
  </div>;
}
function Assign(props:AssignmentProps){
  const [opened,open]=useState(false);
  return opened?<Picker {...props}/>:<button className="ds-btn ds-btn--primary" disabled={props.busy}
    onClick={()=>open(true)}>{props.reassign?'Reassign lifeguard':'Assign lifeguard'}</button>;
}
type AssignmentProps={path:string;onAssign:(id:string)=>void;busy:boolean;reassign:boolean};
function Picker({path,onAssign,busy,reassign}:AssignmentProps){
  const {state,reload}=useResource<Guard[]>(path+'&roster=1',true);
  return <form className="assignment" onSubmit={e=>{
    e.preventDefault();
    onAssign(String(new FormData(e.currentTarget).get('guardId')));
  }}>
    {state.kind==='loading'?<Skeleton label="Loading roster"/>:state.kind==='error'?
      <span role="alert">{state.message}</span>:state.data.length?
      <><Roster guards={state.data}/><button className="ds-btn ds-btn--primary" disabled={busy}>{reassign?'Reassign':'Assign'}</button></>:
      <span>No registered lifeguards.</span>}
    <button type="button" className="ds-btn" disabled={busy||state.kind==='loading'} onClick={reload}>Refresh roster</button>
  </form>;
}
export function Review({kind,id,status,reload}:{kind:'report'|'advisory';id:string;status:string;reload:()=>void}){
  const {message,busy,send,suggestion,failed}=useWrite();
  const transitions:Record<string,string[]>={submitted:['under-review','rejected'],'under-review':['verified','rejected'],verified:['resolved']};
  return <div className="alai-field review-tools" aria-busy={busy}>
    {kind==='report' && (transitions[status]??[]).map(next=><button className="ds-btn" key={next} disabled={busy} onClick={async()=>{
      if(window.confirm('Set report to '+next+'? Verification can change the public risk indicator.') && await send('/api/reports',{id,status:next},'PATCH')) {window.dispatchEvent(new Event('alai-risk'));reload();}
    }}>{next==='under-review'?'Start review':next==='verified'?'Verify report':next==='rejected'?'Reject report':'Resolve report'}</button>)}
    <button className="ds-btn" disabled={busy} onClick={()=>{
      if(window.confirm('Send this description to Google Gemini? Proceed only with approved, non-personal text. Check excerpts against the full record.')) void send('/api/assist',{id,kind,approved:true});
    }}>Suggest category & excerpt</button>
    {message&&<div className={busy?'working':'feedback'} role={failed?'alert':'status'}>{message}</div>}
    {suggestion&&<div className="ai-result" role="status">
      <strong>Gemini suggestion</strong> <span className="op-tag">{title(suggestion.category)}</span>
      <blockquote>{suggestion.summary}</blockquote>
      <small>Source excerpt · Check against the full record before acting.</small>
    </div>}
  </div>;
}

type DeskProps={beachId:string;mode?:'create'|'active'|'history'|'all';onCreated?:()=>void};
export function FieldDesk({beachId,...props}:DeskProps){
  const {isSignedIn,sessionId,isLoaded}=useAuth();
  if(!isLoaded) return null;
  return isSignedIn ? <Session key={sessionId+beachId} {...props} beachId={beachId}/> : <SignInButton mode="modal" forceRedirectUrl={props.mode==='create'?'/tourist#create':'/tourist#exercises'}>
    <button className="ds-btn">{props.mode==='create'?'Sign in to practise an SOS simulation':'Sign in to track your requests and reports'}</button>
  </SignInButton>;
}
function Session({beachId,mode='all',onCreated}:DeskProps){
  const path='/api/field?beachId='+encodeURIComponent(beachId);
  const {state,reload}=useResource<Desk>(path,true);
  const {send,message,busy,clear,failed}=useWrite();
  const [locationError,setError]=useState('');
  async function save(body:unknown,method='POST'){
    setError('');
    if(await send(path,body,method)) {window.dispatchEvent(new Event('alai-inbox'));reload();if(method==='POST') onCreated?.();}
  }
  function create(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const b=Object.fromEntries(new FormData(e.currentTarget));
    for(const name of ['departure','due']) if(b[name]) b[name]=new Date(String(b[name])).toISOString();
    void save({...b,simulated:true});
  }
  const data=state.kind==='ok'?state.data:null;
  const rows=(data?.rows??[]).filter(row=>mode!=='active'||!['resolved','closed','returned'].includes(row.stage));
  const heading=mode==='create'?(data?.role==='fisherman'?'Register a fishing trip':'SOS & missing person'):
    mode==='history'?(data?.role==='fisherman'?'Trip history':'Case history'):data?.role==='lifeguard'?'Response & observations':
    data?.role==='fisherman'?'Active trips':data?.role==='tourist'?'My requests':'Incident exercises';
  return <section className="cc-panel cc-hazard-body alai-field">
    <div className="op-head"><h2>{heading} {data&&<span className="op-tag">{title(data.role)}</span>}</h2>
      <button className="ds-btn" disabled={busy||state.kind==='loading'} onClick={()=>{clear();setError('');reload();}}>Refresh status</button></div>
    <p><strong>Simulation only.</strong> Use fictional scenarios only. No dispatch. Records expire after 30 days.</p>
    {state.kind==='error'?<p role="alert">{state.message} Refresh to retry.</p>:state.kind==='loading'?<Skeleton label="Loading exercises"/>:
      (locationError||message)&&<p role={failed||locationError?'alert':'status'}>{locationError||message}</p>}
    {data && <>
      {data.role==='fisherman' && <p>Fishing suitability is unassessed. Check the forecast and restrictions separately. Trip status updates every 30 seconds while open.</p>}
      {['tourist','fisherman'].includes(data.role)&&<form hidden={mode!=='create' && !!onCreated} onSubmit={create}>
        {data.role==='tourist'?<>
          <label>Practice scenario<select className="ds-input" name="type"><option value="sos">SOS exercise</option><option value="missing">Missing-person exercise</option></select></label>
          <label>Last known area<select name="landmark" className="ds-input">{landmarks.map(l=><option key={l}>{l}</option>)}</select></label>
        </>:<>
          <input type="hidden" name="type" value="trip"/>
          <label>Departure (local time)<input className="ds-input" name="departure" type="datetime-local" required/></label>
          <label>Expected return within seven days<input className="ds-input" name="due" type="datetime-local" required/></label>
        </>}
        <button className="ds-btn ds-btn--primary" disabled={busy}>{data.role==='tourist'?'Start simulation':'Register simulated trip'}</button>
      </form>}
      <div className="alai-history" hidden={mode==='create'}>
      {(data.role==='tourist'||data.reports.length>0)&&<h3>My submitted reports</h3>}
      {data.role==='tourist'&&!data.reports.length&&<p>No submissions here.</p>}
      {data.reports.map((r,i)=><p key={i}>{date(r.createdAt)} · {title(r.category)} · <span className="op-tag">{title(r.status)}</span></p>)}
      <h3>{mode==='active'?'Open at this beach':'Exercise history'} · {rows.length}</h3>
      {!rows.length && <p>No matching exercises at this beach. Check open exercises across beaches.</p>}
      {data.truncated&&<p>Latest 100 exercises and 50 reports only.</p>}
      {rows.map(row=><article id={'exercise-'+row.id} tabIndex={-1} className="cc-hazard-record" key={row.id} data-late={row.overdue}>
        <h3>{row.type==='sos'?'SOS':row.type==='missing'?'Missing person':'Fishing trip'} <span className="op-tag" data-stage={row.stage}>{title(row.stage)}</span>
          {!['returned','resolved','closed'].includes(row.stage)&&row.priority==='Urgent'&&<span className="op-tag urgent">Urgent</span>}</h3>
        {row.overdue&&<strong role="alert">Overdue · Return unconfirmed since {date(row.due!)}. Simulation only.</strong>}
        <p>{row.landmark} · {date(row.updated)} · #{row.id.slice(-6)}</p>
        {row.departure&&row.due&&<p>{date(row.departure)} – {date(row.due)}</p>}
        {row.point&&<p>Shared approximate position {row.point.lat}, {row.point.lng} · {date(row.point.at)}</p>}
        <details><summary>History</summary>{row.history.map((h,i)=><p key={i}>{date(h.at)} · {title(h.action)} {h.observation}</p>)}</details>
        {!!row.actions.length&&<div className="op-actions">{row.actions.map(action=>{
          const body={action,id:row.id,version:row.version};
          if(action==='assign') return <Assign key={row.version} path={path} busy={busy} reassign={row.stage!=='submitted'}
            onAssign={guardId=>void save({...body,guardId},'PATCH')}/>;
          if(action==='share') return <button key={action} className="ds-btn" disabled={busy} onClick={()=>{
            setError('');
            if(!window.confirm('Share your current position once, rounded to 0.01° with assigned authorities? Visible on refresh for up to one hour. Stored until revoked, returned or deleted after 30 days.')) return;
            if(!navigator.geolocation){setError('Position unavailable');return;}
            navigator.geolocation.getCurrentPosition(({coords})=>void save({...body,consent:true,lat:Math.round(coords.latitude*100)/100,lng:Math.round(coords.longitude*100)/100},'PATCH'),()=>setError('Location unavailable or declined'),{timeout:10000});
          }}>Share approximate location once</button>;
          return <form key={action+row.version} onSubmit={e=>{e.preventDefault();setError('');void save({...body,...Object.fromEntries(new FormData(e.currentTarget))},'PATCH');}}>

            {['observe','resolve','close','escalate'].includes(action)&&<select aria-label={'Observation for '+action} className="ds-input" name="observation" required defaultValue=""><option value="">Choose observation</option>{observations.map(x=><option key={x}>{x}</option>)}</select>}
            <button className="ds-btn" disabled={busy}>{action==='return'?'Confirm safe return':action==='revoke'?'Remove shared position':title(action)}</button>
          </form>;
        })}</div>}
      </article>)}
      </div>
    </>}
  </section>;
}

type InboxProps={choose:(id:string,track?:boolean,history?:boolean)=>void;priority?:boolean};
export function ExerciseInbox({choose,priority}:InboxProps){
  const {sessionId,isSignedIn}=useAuth();
  return isSignedIn?<><Notifications priority={priority} key={'updates-'+sessionId} choose={choose}/><Inbox key={sessionId} choose={choose}/></>:null;
}
function Inbox({choose}:InboxProps){
  const {state,reload}=useResource<{role:string;items:{beachId:string;type:string;stage:string;updated:string}[];truncated:boolean}>('/api/field?inbox=1',true);
  const data=state.kind==='ok'?state.data:null;
  const late=data?.items.filter(i=>i.stage==='overdue').length;
  return <details className="cc-panel cc-hazard-body alai-field">
    <summary>Open exercises across beaches {data && '· '+data.items.length+(data.truncated?'+':'')}
      {!!late&&<span className="op-tag urgent" role="alert">{late} overdue</span>}
      {state.kind==='error'?' · Unavailable — expand to retry':state.kind==='loading'?<Skeleton label="Loading inbox"/>:''}</summary>
    <button type="button" className="ds-btn" disabled={state.kind==='loading'} onClick={()=>{reload();window.dispatchEvent(new Event('alai-desk'));}}>Refresh inbox</button>
    {state.kind==='error'&&<p role="alert">{state.message}</p>}
    <p>Simulation only. Select a beach to open its records. Updates every 30 seconds while open.</p>
    {data?.items.map((item,index)=><button className="ds-btn" key={index} onClick={()=>{
      choose(item.beachId,true);
      window.requestAnimationFrame(()=> (document.getElementById('exercises')??document.getElementById('desk-incidents'))?.scrollIntoView());
    }}>{getBeach(item.beachId)?.name} · {title(item.type)} · <span className={'op-tag '+(item.stage==='overdue'?'urgent':'')}>{title(item.stage)}</span> · {date(item.updated)}</button>)}
  </details>;
}
