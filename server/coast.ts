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
const cache=new Map<string,{until:number;value:Coast['weather']}>();
export async function weather(beach:{id:string;lat:number;lng:number}){
  const hit=cache.get(beach.id);
  if(hit&&hit.until>Date.now()) return hit.value;
  try{
    const response=await fetch('https://api.open-meteo.com/v1/forecast?current=wind_speed_10m,wind_gusts_10m&wind_speed_unit=kmh&timeformat=unixtime&latitude='+beach.lat+'&longitude='+beach.lng,{signal:AbortSignal.timeout(4000)});
    if(!response.ok) return null;
    const value=weatherData(await response.json(),Date.now());
    if(value) cache.set(beach.id,{until:Math.min(Date.now()+600000,Date.parse(value.time)+3600000),value});
    return value;
  }catch{return null;}
}
