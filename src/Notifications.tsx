import { useEffect, useRef, useState } from 'react';
import type { Updates } from '../shared/notifications';
import { getBeach } from '../shared/geo/beaches';
import { useResource } from './tourist/useResource';
import { useWrite } from './useWrite';
import './styles/notifications.css';

const path = '/api/notifications';
const pushStatus = {
  waiting:'Enabled · waiting for a new update',
  attempting:'Sending to push service',
  accepted:'Accepted by push service · delivery unconfirmed',
  failed:'Push service rejected the last request',
  unknown:'Last push outcome unknown',
  expired:'Subscription expired · enable again'
};
import {createPortal} from 'react-dom';
import {Skeleton} from './Skeleton';
import {formatDateTime as date} from './tourist/format';

function revealInbox() {
  const box=document.querySelector<HTMLDetailsElement>('#notifications');
  if(!box) return;
  box.open=true;
  box.querySelector('summary')?.focus({preventScroll:true});
  box.scrollIntoView({block:'start'});
}

export function Notifications({choose,priority}:{choose:(id:string,track?:boolean,history?:boolean)=>void;priority?:boolean}) {
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>setSlot(document.getElementById('alai-bell-slot')));
    const open=()=>{if(location.hash==='#notifications') revealInbox();};
    open();
    window.addEventListener('hashchange',open);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('hashchange',open);};
  },[]);
  useEffect(()=>{if(priority) revealInbox();},[priority]);
  const {state,reload} = useResource<Updates>(path,true);
  const {send,failed,busy,message,clear} = useWrite();
  const [problem,setProblem] = useState('');
  const [enabling,setEnabling] = useState(false);
  const cancel = useRef<() => void>(()=>{});
  const [tracking,setTracking] = useState(false);
  useEffect(()=>()=>cancel.current(),[]);
  function navigate(beachId:string, exerciseId?:string) {
    cancel.current();
    setProblem('');
    setTracking(!!exerciseId);
    choose(beachId,!!exerciseId,!!exerciseId);
    if(!exerciseId) document.getElementById('notifications')?.removeAttribute('open');
    if (!exerciseId) {
      const frame = requestAnimationFrame(()=>{
        (document.getElementById('overview') ?? document.getElementById('map-heading'))?.scrollIntoView({block:'center'});
      });
      cancel.current = ()=>cancelAnimationFrame(frame);
      return;
    }
    // The selected beach may still be fetching its scoped exercise list.
    const reveal = () => {
      const card = document.getElementById('exercise-'+exerciseId);
      const history = card?.querySelector('details');
      if (!card || !history) return;
      cancel.current();
      setTracking(false);
      document.getElementById('notifications')?.removeAttribute('open');
      history.open = true;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'start'});
    };
    const observer = new MutationObserver(reveal);
    const timeout = window.setTimeout(()=>{
      cancel.current();
      setTracking(false);
      revealInbox();
      setProblem('Request unavailable in the current exercise list. Refresh notifications and try again.');
    },22000);
    const stop = () => { cancel.current(); setTracking(false); };
    const frame = requestAnimationFrame(reveal);
    cancel.current = ()=>{
      observer.disconnect();
      window.clearTimeout(timeout);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown',stop);
      window.removeEventListener('keydown',stop);
    };
    window.addEventListener('pointerdown',stop);
    window.addEventListener('keydown',stop);
    observer.observe(document.body,{subtree:true,childList:true});
    window.dispatchEvent(new Event('alai-desk'));
  }
  const [all,setAll] = useState(false);
  const data = state.kind==='ok' ? state.data : null;
  const fresh = data?.items.filter(i=>!i.acknowledged) ?? [];
  const visible = all ? (data?.items ?? []) : fresh;
  const list = priority?[...visible].sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent)):visible;
  const urgent = fresh.filter(i=>i.urgent).length;
  const supported = typeof window!=='undefined' && window.isSecureContext && 'serviceWorker' in navigator &&
    'PushManager' in window && 'Notification' in window;
  const enabled = data?.push && data.push.state!=='expired';
  const locked = enabling || busy;
  async function toggle() {
    clear();
    setProblem('');
    if (enabled) {
      if (await send(path,{action:'unsubscribe'})) reload();
      return;
    }
    if (!data?.publicKey || !supported) return;
    setEnabling(true);
    try {
      if (await Notification.requestPermission()!=='granted') {
        setProblem('Permission was not granted. Your in-app inbox still works.');
        return;
      }
      await navigator.serviceWorker.register('/alai-push.js');
      const {pushManager} = await navigator.serviceWorker.ready;
      const existing = await pushManager.getSubscription();
      if(existing) await existing.unsubscribe();
      const sub = await pushManager.subscribe({userVisibleOnly:true, applicationServerKey:data.publicKey});
      if (await send(path,{action:'subscribe',endpoint:sub.endpoint})) reload();
    } catch {
      setProblem('Could not enable push. Check browser permissions and retry.');
    } finally { setEnabling(false); }
  }
  return <>
    {slot && createPortal(<button type="button" aria-controls="notifications"
      aria-label={data?'Notifications, '+fresh.length+(data.truncated?' in latest 50':'')+' unread':'Open notifications'}
      className="alai-bell" onClick={revealInbox}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7ZM10 21h4M12 2v1"/>
      </svg>
      {data && <b data-urgent={urgent>0}>{fresh.length}{data.truncated?'*':''}</b>}
    </button>,slot)}
    <details id="notifications" className="cc-panel cc-hazard-body alai-field alai-updates">
    <summary>{priority?'Priority alerts · Urgent first':'Notifications'} <span aria-live="polite">
      {data ? <><span className="op-tag">{fresh.length} new</span>
        {urgent>0 && <span className="op-tag urgent">{urgent} urgent</span>}</> :
        state.kind==='error' ? 'Unavailable · expand to retry' : <Skeleton label="Checking updates"/>}
    </span></summary>
    <div className="op-head">
      <small>{data && 'Checked '+date(data.checked)+' · '}Refreshes every 30 seconds while visible</small>
      <button className="ds-btn" type="button" disabled={locked || state.kind==='loading'}
        onClick={()=>{clear();setProblem('');reload();}}>Refresh notifications</button>
    </div>
    {state.kind==='error' && <p role="alert">{state.message}</p>}
    <p>Marking an update as read only changes your inbox. It never accepts an assignment or contacts responders.</p>
    {message && <p role={failed?'alert':'status'}>{message}</p>}
    {tracking && <p role="status">Opening request history…</p>}
    {problem && <p role="alert">{problem}</p>}
    {data && <>
      <div className="op-head">
        <strong>{data.truncated?'Latest 50 updates':visible.length+' of '+data.items.length+' updates'}</strong>
        {fresh.length>0 && <button type="button" className="ds-btn" disabled={locked}
          onClick={async()=>{clear();setProblem('');if(await send(path,{action:'read-all',ids:fresh.map(i=>i.id)})) reload();}}>
          {data.truncated?'Mark latest 50 as read':'Mark all as read'}</button>}
        <button className="ds-btn" type="button" aria-pressed={all} onClick={()=>setAll(!all)}>
          {all?'Show new only':'Show read notifications'}</button>
      </div>
      {!list.length && <p>{all?'No current updates.':'No new updates in this list.'}</p>}
      <div className="update-list">{list.map(item=>
        <div className="op-head" key={item.id} data-urgent={item.urgent}>
          <div><strong>{getBeach(item.beachId)?.name ?? item.beachId}</strong>
            <span className={'op-tag'+(item.urgent?' urgent':'')} data-kind={item.kind}>{item.label.replace(/[-_]/g,' ')}</span>
            <time dateTime={item.at}>{date(item.at)}</time></div>
          <div className="update-buttons">
            <button type="button" className="ds-btn" onClick={()=>navigate(item.beachId)}>View beach</button>
            {item.kind==='exercise' && item.exerciseId &&
              <button type="button" className="ds-btn" onClick={()=>navigate(item.beachId,item.exerciseId)}>Track request</button>}
            {item.acknowledged ? <span className="op-tag">Read</span> :
              <button type="button" className="ds-btn ds-btn--primary" disabled={locked}
                onClick={async()=>{if(await send(path+'/'+item.id+'/acknowledge',{})) reload();}}>Mark as read</button>}
          </div>
        </div>)}</div>
      {(data.publicKey || data.push) && <details>
        <summary>Optional browser push</summary>
        <p>One browser per account for 30 days. Generic alerts can appear after sign-out. Enable only on a private device. Delivery may be delayed or missed.</p>
        {data.push && <p>{pushStatus[data.push.state]} · {date(data.push.at)}</p>}
        {!data.publicKey && <p>Push is paused on the server.</p>}
        {enabled || (supported && data.publicKey) ?
          <button type="button" className="ds-btn" disabled={locked} onClick={toggle}>
            {enabled?'Disable account push':enabling?'Enabling…':'Enable on this browser'}</button> :
          !supported && <p>This browser does not support push here.</p>}
      </details>}
    </>}
  </details></>;
}
