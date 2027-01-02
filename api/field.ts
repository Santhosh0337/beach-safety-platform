import {allowWrite} from '../server/policy.js';
import type { VercelRequest,VercelResponse } from '@vercel/node';
import { ObjectId, type Filter } from 'mongodb';
import { authenticateClerkRequest } from '../server/auth/clerk.js';
import { getUserAccess, getRoleCollection } from '../server/auth/roles.js';
import { getDb } from '../server/db/mongodb.js';
import { authorizedBeachIds } from '../shared/access.js';
import { observations } from '../shared/field.js';
import { isRegisteredBeachId } from '../shared/geo/beaches.js';
import { actions, newJob, point, changeStage, present, type Job } from '../server/field.js';

export default async function handler(req:VercelRequest,res:VercelResponse) {
  res.setHeader('Cache-Control','private, no-store');
  const fail=(code:number,error:string)=>res.status(code).json({error});
  if(!['GET','POST','PATCH'].includes(req.method??'')) return fail(405,'Unsupported method');
  try {
    const session=await authenticateClerkRequest(req);
    const auth=session.status==='signed-in'?session.toAuth():null;
    if(!auth?.isAuthenticated || !auth.userId) return fail(401,'Sign in first');
    if(!allowWrite(req,res,auth.userId,'field')) return;
    const user=auth.userId, access=await getUserAccess(user), now=new Date();
    const beachId=new URL(req.url??'/','http://localhost').searchParams.get('beachId');
    if(!beachId && req.method==='GET' && new URL(req.url??'/','http://localhost').searchParams.get('inbox')==='1'){
      const filter:Filter<Job>=access.role==='authority'?{beachId:{$in:authorizedBeachIds(access)}}:
        access.role==='lifeguard'?{guard:user,type:{$in:['sos','missing']}}:{owner:user};
      const jobs=await (await getDb()).collection<Job>('field_exercises').find({
        ...filter,purgeAt:{$gt:now},stage:{$nin:['closed','returned','resolved']}
      },{projection:{_id:0,beachId:1,stage:1,due:1,type:1,updated:1}}).sort({updated:-1}).limit(101).toArray();
      return res.status(200).json({role:access.role,items:jobs.slice(0,100).map(row=>({
        beachId:row.beachId,type:row.type,stage:row.due&&row.due<=now?'overdue':row.stage,updated:row.updated
      })),truncated:jobs.length>100});
    }
    if(!beachId||!isRegisteredBeachId(beachId)) return fail(400,'Choose a registered beach');
    const admin=authorizedBeachIds(access).includes(beachId);
    if(access.role==='authority'&&!admin) return fail(403,'Outside assigned region');
    if(req.method==='GET' && new URL(req.url??'/','http://localhost').searchParams.has('roster')){
      if(!admin) return fail(403,'Regional authority access required');
      const guards=await (await getRoleCollection()).find({role:'lifeguard'},
        {projection:{displayName:1,clerkUserId:1}}).sort({_id:1}).toArray();
      return res.status(200).json(guards.map(g=>({
        id:g._id.toString(),
        label:((typeof g.displayName==='string' && g.displayName.trim().slice(0,60)) || 'Lifeguard')+' · '+g.clerkUserId.slice(-6)
      })));
    }
    const scope:Filter<Job>=admin?{beachId}:access.role==='lifeguard'?{beachId,guard:user,type:{$in:['sos','missing']}}:{beachId,owner:user};
    scope.purgeAt={ $gt:now };
    const db=await getDb(), col=db.collection<Job>('field_exercises');
    await col.createIndex({purgeAt:1},{expireAfterSeconds:0});
    await col.createIndex({owner:1},{unique:true,partialFilterExpression:{type:'trip',stage:'active'}});
    if(req.method==='GET') {
      const rows=await col.find(scope).sort({updated:-1}).limit(101).toArray();
      const reports=await db.collection('hazard_reports').find({submittedBy:user,beachId},{projection:{_id:0,category:1,status:1,createdAt:1}}).sort({createdAt:-1}).limit(51).toArray();
      return res.status(200).json({role:access.role,rows:rows.slice(0,100).map(j=>present(j,user,access,now)),reports:reports.slice(0,50),truncated:rows.length>100||reports.length>50});
    }
    const b=req.body;
    if(!b||typeof b!=='object'||Array.isArray(b)) return fail(400,'Invalid request');
    if(req.method==='POST') {
      const data=newJob(b,access.role,now);
      if(!data) return fail(400,'Check your role, exercise confirmation and dates');
      const row={...data,beachId,_id:new ObjectId(),owner:user,version:1,updated:now,purgeAt:new Date(+now+30*86400000),
        history:[{at:now,actor:user,action:'created',observation:''}]};
      await col.insertOne(row);
      return res.status(201).json({saved:true});
    }
    if((b.guard!==undefined && b.guardId!==undefined) || typeof b.id!=='string'||!/^[a-f0-9]{24}$/.test(b.id)||!Number.isSafeInteger(b.version)) return fail(400,'Invalid revision');
    const filter={...scope,_id:new ObjectId(b.id),version:b.version};
    const job=await col.findOne(filter);
    if(!job) return fail(409,'Record unavailable or changed. Refresh.');
    const action=b.action;
    if(!actions(job,user,access,now).includes(action)) return fail(403,'Action unavailable');
    const stage=changeStage(job,action);
    const fields:Partial<Job>={stage,updated:now};
    if(action==='assign'){
      if(b.guardId!==undefined){
        if(typeof b.guardId!=='string'||!/^[a-f0-9]{24}$/.test(b.guardId)) return fail(400,'Choose a lifeguard');
        const guard=await (await getRoleCollection()).findOne({_id:new ObjectId(b.guardId),role:'lifeguard'});
        if(!guard) return fail(409,'Lifeguard unavailable. Refresh the roster.');
        fields.guard=guard.clerkUserId;
      }else{
      if(typeof b.guard!=='string'||!/^user_[\w-]{1,120}$/.test(b.guard)||
        !await (await getRoleCollection()).findOne({clerkUserId:b.guard,role:'lifeguard'})) return fail(400,'Select a registered lifeguard account');
      fields.guard=b.guard;
      }
    }
    if(action==='share'){
      fields.point=point(b,now);
      if(!fields.point) return fail(400,'Valid coordinates and consent required');
    }
    const observation=observations.find(x=>x===b.observation)??'';
    if(['observe','resolve','escalate','close'].includes(action)&&!observation) return fail(400,'Choose an observation');
    const result=await col.updateOne(filter,{$set:fields,$inc:{version:1},
      ...(['revoke','return'].includes(action)?{$unset:{point:'' as const}}:{}),
      $push:{history:{$each:[{actor:user,at:now,action,observation}],$slice:-100}}});
    if(!result.matchedCount) return fail(409,'Record changed. Refresh.');
    return res.status(200).json({saved:true});
  } catch(e) {
    if(e && typeof e==='object' && 'code' in e && e.code===11000) return fail(409,'An active trip already exists. Return to its departure beach to close it.');
    return fail(503,'Exercise records unavailable. Refresh before retrying.');
  }
}
