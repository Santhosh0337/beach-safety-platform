import { getDb } from './db/mongodb.js';
import type { RiskAssessment } from './risk/engine.js';
import type { Coast } from '../shared/notices.js';

export async function restrictions(beachId:string) {
  const col=(await getDb()).collection('public_notices');
  const scope={beachId,withdrawn:false,expires:{$gt:new Date()}};
  const row=await col.findOne({...scope,topic:{$in:['Closure','Critical hazard']}});
  return Boolean(row);
}
export async function remember(assessment:RiskAssessment, modelTime:string|null){
  const db=await getDb();
  const col=db.collection<{_id:string;time:Date;assessment:RiskAssessment;modelTime:string|null}>('assessment_history');
  const time=new Date();
  await col.createIndex({time:1},{expireAfterSeconds:90*86400});
  const id=[assessment.beachId,Math.floor(+time/900000),assessment.level,assessment.provenance].join(':');
  await col.updateOne({_id:id},{$setOnInsert:{time,assessment,modelTime}},{upsert:true});
}
export function weatherData(body:unknown,now:number):Coast['weather']{
  const data=body as {current?:Record<string,unknown>;current_units?:Record<string,string>};
  const {wind_speed_10m:wind,wind_gusts_10m:gust,time}=data?.current??{};
  if(typeof time!=='number'||!Number.isFinite(time)||time*1000>now||now-time*1000>3600000||
    typeof wind!=='number'||typeof gust!=='number'||![wind,gust].every(x=>Number.isFinite(x)&&x>=0)||
    data?.current_units?.wind_speed_10m!=='km/h'||data.current_units.wind_gusts_10m!=='km/h') return null;
  return {wind,gust,time:new Date(time*1000).toISOString()};
}

type Wind = NonNullable<Coast['weather']>;
type Beach = {id:string;lat:number;lng:number};

export function windReading(body:unknown, now:number):Wind|null {
  const current=weatherData(body,now);
  if(current) return current;
  const data=body as {hourly?:Record<string,unknown>;hourly_units?:unknown};
  const {time,wind_speed_10m:speed,wind_gusts_10m:gust}=data?.hourly??{};
  if(!Array.isArray(time)||!Array.isArray(speed)||!Array.isArray(gust)||
     time.length!==speed.length||time.length!==gust.length) return null;
  let best:Wind|null=null;
  for(let i=0;i<time.length;i++){
    const row=weatherData({current_units:data.hourly_units,current:{
      time:time[i],wind_speed_10m:speed[i],wind_gusts_10m:gust[i]
    }},now);
    if(row&&(!best||row.time>best.time)) best={...row,hourly:true};
  }
  return best;
}

const cache=new Map<string,{until:number;value:Wind|null}>();
const pending=new Map<string,Promise<Wind|null>>();
// A quota response applies across beaches on this API process.
let primaryUntil=0;
let backupUntil=0;
export function retryTime(header:string|null,now:number){
  const parsed=header && /^\d+$/.test(header)?now+Number(header)*1000:Date.parse(header??'');
  return Number.isFinite(parsed)?Math.max(now+60000,parsed):now+300000;
}

type Forecast={
  properties?:{
    meta?:{units?:{wind_speed?:string}};
    timeseries?:{time?:string;data?:{instant?:{details?:{wind_speed?:number}}}}[];
  };
};
export function metReading(body:unknown,now:number):Wind|null{
  const props=(body as Forecast)?.properties;
  if(props?.meta?.units?.wind_speed!=='m/s'||!Array.isArray(props.timeseries)) return null;
  let best:Wind|null=null;
  for(const row of props.timeseries){
    const speed=row?.data?.instant?.details?.wind_speed;
    const at=Date.parse(row?.time??'');
    if(typeof speed!=='number'||!Number.isFinite(speed)||speed<0||
       !Number.isFinite(at)||at>now||now-at>=3600000) continue;
    if(!best||Date.parse(best.time)<at) best={
      source:'met.no',time:new Date(at).toISOString(),wind:Math.round(speed*36)/10,gust:null
    };
  }
  return best;
}
async function backup(beach:Beach):Promise<Wind|null>{
  if(Date.now()<backupUntil) return null;
  let until=Date.now()+60000;
  let value:Wind|null=null;
  try{
    const url='https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+
      beach.lat.toFixed(4)+'&lon='+beach.lng.toFixed(4);
    const response=await fetch(url,{
      headers:{'User-Agent':'Alai/0.11 https://beach-safety-platform.vercel.app/ https://github.com/Santhosh0337/beach-safety-platform'},
      signal:AbortSignal.timeout(4500)
    });
    const expires=Date.parse(response.headers.get('expires')??'');
    if(Number.isFinite(expires)) until=Math.max(until,expires);
    if(response.ok){
      value=metReading(await response.json(),Date.now());
      until=Math.max(until,Date.now()+600000);
      if(!value) console.warn('[wind] MET Norway missing current wind',beach.id);
    }else{
      console.warn('[wind] MET Norway HTTP',response.status);
      if([403,429,503].includes(response.status))
        backupUntil=Math.max(until,retryTime(response.headers.get('retry-after'),Date.now()));
    }
  }catch(error){
    console.warn('[wind] MET Norway',error instanceof Error?error.name:'Network failure');
  }
  cache.set(beach.id,{until,value});
  return value;
}
async function loadWind(beach:Beach):Promise<Wind|null>{
  const fields='wind_speed_10m,wind_gusts_10m';
  const params=new URLSearchParams({
    current:fields,hourly:fields,forecast_days:'1',wind_speed_unit:'kmh',
    timeformat:'unixtime',latitude:String(beach.lat),longitude:String(beach.lng)
  });
  const cooldown=15000;
  for(let attempt=0;attempt<2;attempt++){
    if(Date.now()<primaryUntil) return backup(beach);
    try{
      const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,
        {signal:AbortSignal.timeout(5500)});
      if(response.ok){
        const value=windReading(await response.json(),Date.now());
        if(value){
          cache.set(beach.id,{until:Math.min(Date.now()+(value.hourly?120000:600000),Date.parse(value.time)+3600000),value});
          return value;
        }
        console.warn('[wind]',beach.id,'No recent valid reading in km/h');
        break;
      }
      console.warn('[wind]',beach.id,'HTTP',response.status);
      if(response.status===429){
        primaryUntil=Math.max(primaryUntil,retryTime(response.headers.get('retry-after'),Date.now()));
        return backup(beach);
      }
      if(response.status<500) break;
    }catch(error){
      console.warn('[wind]',beach.id,error instanceof Error?error.name:'Network failure');
    }
    if(!attempt) await new Promise(resolve=>setTimeout(resolve,350));
  }
  cache.set(beach.id,{until:Date.now()+cooldown,value:null});
  return null;
}
export async function weather(beach:Beach){
  const hit=cache.get(beach.id);
  if(hit&&hit.until>Date.now()){
    if(hit.value && Date.now()-Date.parse(hit.value.time)>=3600000) return null;
    return hit.value;
  }
  const existing=pending.get(beach.id);
  if(existing) return existing;
  const request=loadWind(beach).finally(()=>pending.delete(beach.id));
  pending.set(beach.id,request);
  return request;
}
