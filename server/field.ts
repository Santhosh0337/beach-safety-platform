import type { ObjectId } from 'mongodb';
import { authorizedBeachIds, type UserAccess } from '../shared/access.js';
import { landmarks, nextStep, toStage, types, type CaseType, type Stage } from '../shared/field.js';

export type Job = { _id:ObjectId; type:CaseType; stage:Stage; version:number; beachId:string; landmark:string;
  priority:string; owner:string; guard?:string; updated:Date; purgeAt:Date; departure?:Date; due?:Date;
  point?:{lat:number;lng:number;at:Date}; history:{at:Date;action:string;actor:string;observation:string}[] };

export function actions(job:Job, user:string, access:UserAccess, now:Date):string[] {
  if(job.type==='trip') {
    if(job.owner!==user || job.stage!=='active') return [];
    return ['return',...(job.point?['revoke']:[]),...(access.role==='fisherman' && job.departure && job.departure<=now && job.due && now<job.due ? ['share']:[])];
  }
  if(authorizedBeachIds(access).includes(job.beachId)) {
    return ['submitted','escalated','assigned','acknowledged','en-route','on-scene'].includes(job.stage)?['assign','close']:[];
  }
  if(access.role!=='lifeguard'||job.guard!==user||['submitted','escalated','resolved','closed'].includes(job.stage)) return [];
  return [...nextStep[job.stage],'observe'];
}

export function point(input:Record<string,unknown>,at:Date) {
  const {lat,lng,consent}=input;
  if(consent!==true || typeof lat!=='number'||typeof lng!=='number'||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return;
  return {lat:Math.round(lat*100)/100,lng:Math.round(lng*100)/100,at};
}

export function newJob(input:Record<string,unknown>,role:string,now:Date) {
  const type=types.find(t=>t===input.type);
  if(!type || input.simulated!==true) return;
  if(type==='trip') {
    if(role!=='fisherman'||typeof input.departure!=='string'||typeof input.due!=='string') return;
    const departure=new Date(input.departure),due=new Date(input.due);
    if(!(departure.getTime()>=now.getTime()-86400000 && departure.getTime()<due.getTime() && due>now && due.getTime()<=now.getTime()+7*86400000)) return;
    return {type,stage:'active' as const,departure,due,landmark:'Departure beach',priority:'Routine'};
  }
  const landmark=landmarks.find(l=>l===input.landmark);
  if(landmark && role==='tourist') return {type,stage:'submitted' as const,landmark,priority:'Urgent'};
}

export function present(job:Job,user:string,access:UserAccess,now:Date) {
  const {type,stage,version,beachId,landmark,priority,departure,due,updated,history}=job;
  const overdue=!!due && stage==='active' && due<=now;
  return {id:job._id.toHexString(),type,stage,version,beachId,landmark,priority,departure,due,updated,overdue,
    actions:actions(job,user,access,now),
    point:stage==='active' && job.point && now.getTime()-job.point.at.getTime()<3600000 ? job.point:undefined,
    history:history.map(({at,action,observation})=>({at,action,observation:job.owner===user?'':observation}))};
}
export function changeStage(job:Job,action:string) {
  return Object.hasOwn(toStage,action)?toStage[action]:job.stage;
}
