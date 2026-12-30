import { type FormEvent } from 'react';
import { topics, type Coast } from '../shared/notices';
import { useResource } from './tourist/useResource';
import { useWrite } from './useWrite';
import {formatDateTime as date} from './tourist/format';
import {Skeleton} from './Skeleton';
export function CoastPanel({beachId,manage=false}:{beachId:string;manage?:boolean}){
  const path='/api/coast?beachId='+encodeURIComponent(beachId);
  const {state,reload}=useResource<Coast>(path,false);
  const {send,message,busy,clear,failed}=useWrite();
  const data=state.kind==='ok'?state.data:null;
  async function publish(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=e.currentTarget;
    const body=Object.fromEntries(new FormData(f));
    if(!window.confirm('Publish this information publicly? Closure and critical notices override beach risk. Never publish private or fictional information.')) return;
    if(await send(path,{...body,expires:new Date(String(body.expires)).toISOString(),confirm:true})){f.reset();window.dispatchEvent(new Event('alai-risk'));reload();}
  }
  return <section className="cc-panel cc-hazard-body alai-field">
    <div className="op-head"><h3>Public notices and conditions</h3>
      <button className="ds-btn" disabled={busy||state.kind==='loading'} onClick={()=>{clear();reload();}}>Refresh notices</button></div>
    <p>Manual entries · Check each original source. No automatic official feed.</p>

    {state.kind==='error'?<p role="alert">{state.message} Check local notices or refresh.</p>:state.kind==='loading'?<Skeleton label="Loading notices"/>:message&&<p role={failed?'alert':'status'}>{message}</p>}
    {data&&<>
      {!data.notices.length&&<p>No current entries for hazards, facilities or restrictions. Conditions remain unconfirmed.</p>}
      {data.notices.map(n=><article className="cc-hazard-record" key={n.id}><strong>{n.topic} · {n.title}</strong>
        <p>Entered {date(n.issued)} · Review by {date(n.expires)} · <a href={n.source} target="_blank" rel="noreferrer">Check source</a></p>
        {manage&&<button className="ds-btn" disabled={busy} onClick={async()=>{if(window.confirm('Withdraw this public notice?')&&await send(path,{id:n.id},'PATCH')) {window.dispatchEvent(new Event('alai-risk'));reload();}}}>Withdraw</button>}
      </article>)}
      {data.weather?<p>
        {data.weather.source==='met.no'?<>
          <a href="https://api.met.no/weatherapi/locationforecast/2.0/documentation">MET Norway</a> · Backup model ·
          {' '}<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Converted from m/s
        </>:data.weather.hourly?'Open-Meteo hourly model':'Open-Meteo model'}
        {' · '}{date(data.weather.time)} · Wind {data.weather.wind} km/h
        {data.weather.gust===null?' · Gusts unavailable':' · Gusts '+data.weather.gust+' km/h'}.
        Wind is shown for context only.
      </p>:<p>Wind forecast unavailable. Try refreshing later.</p>}
      <p>Fishing · {data.notices.some(n=>['Closure','Fishing restriction','Critical hazard'].includes(n.topic))?'Restriction or critical notice recorded. Review the source.':'Suitability unknown. No fishing clearance is implied.'}</p>
      <details><summary>Recent beach assessments ({data.history.length})</summary>
        <p>On-demand snapshots, latest 12. Historical levels do not describe current conditions.</p>
        {data.history.map((h,i)=><p key={i}>{date(h.time)} · {h.level} · {h.reasons.join(' ')}</p>)}
      </details>
      {manage&&<details><summary>Manage public notices · administrators only</summary>
        <form onSubmit={publish}>
          <label>Type<select className="ds-input" name="topic">{topics.map(t=><option key={t}>{t}</option>)}</select></label>
          <label>Public text<input className="ds-input" name="title" minLength={5} maxLength={150} required/></label>
          <label>Government source URL (.gov.in or .nic.in)<input className="ds-input" name="source" type="url" required/></label>
          <label>Expiry within 30 days<input className="ds-input" name="expires" type="datetime-local" required/></label>
          <label><input type="checkbox" required/> I checked the source and its applicability to this beach.</label>
          <button className="ds-btn" disabled={busy}>Publish notice</button>
        </form>
      </details>}
    </>}
  </section>;
}
