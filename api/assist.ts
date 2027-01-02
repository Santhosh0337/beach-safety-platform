import {allowWrite} from '../server/policy.js';
import type { VercelRequest,VercelResponse } from '@vercel/node';
import { ObjectId } from 'mongodb';
import { authenticateClerkRequest } from '../server/auth/clerk.js';
import { getUserAccess } from '../server/auth/roles.js';
import { getDb } from '../server/db/mongodb.js';
import { authorizedBeachIds } from '../shared/access.js';
import { analyze } from '../server/assistant.js';

export default async function handler(req:VercelRequest,res:VercelResponse) {
  res.setHeader('Cache-Control','no-store');
  const fail=(code:number,error:string)=>res.status(code).json({error});
  if(req.method!=='POST') return fail(405,'POST required');
  try{
    const session=await authenticateClerkRequest(req);
    const auth=session.status==='signed-in'?session.toAuth():null;
    if(!auth?.isAuthenticated||!auth.userId) return fail(401,'Sign in first');
    if(!allowWrite(req,res,auth.userId,'assist')) return;
    const allowed=authorizedBeachIds(await getUserAccess(auth.userId));
    if(!allowed.length) return fail(403,'Authority access required');
    const {kind,id,approved}=req.body??{};
    if(!['report','advisory'].includes(kind)||typeof id!=='string'||!/^[a-f0-9]{24}$/.test(id)||approved!==true) return fail(400,'Check the record and permission');
    const {GEMINI_API_KEY:key,GEMINI_MODEL:model}=process.env;
    if(!key||!model) return fail(503,'Gemini is disabled. Configure the server key and model.');
    const db=await getDb();
    const record=await db.collection(kind==='report'?'hazard_reports':'advisory_registry').findOne({_id:new ObjectId(id),beachId:{$in:allowed}},
      {projection:{description:1}});
    if(!record) return fail(404,'Record unavailable');
    const text=record.description;
    if(typeof text!=='string'||!text.trim()||text.length>1000||/@|https?:|\d{4}|\d+\.\d{3}|user_|missing person/i.test(text)) return fail(422,'Potential sensitive content. Review manually.');
    const quotas=db.collection<{_id:string; count:number; purgeAt:Date}>('assistant_limits');
    await quotas.createIndex({purgeAt:1},{expireAfterSeconds:0});
    const usage=await quotas.findOneAndUpdate({_id:auth.userId+':'+Math.floor(Date.now()/60000)},{$inc:{count:1},$setOnInsert:{purgeAt:new Date(Date.now()+3600000)}},{upsert:true,returnDocument:'after'});
    if(!usage||usage.count>5) return fail(429,'Wait a minute before retrying.');
    const result=await analyze(text,key,model);
    if(result==='limited') return fail(429,'Gemini rate limit. Try later.');
    if(!result) return fail(502,'No validated output. Review manually.');
    return res.status(200).json(result);
  }catch(error){
    if(error instanceof Error && error.name==='TimeoutError') return fail(504,'Gemini timed out. Retry later or review manually.');
    return fail(503,'Assistant unavailable. Review manually.');}
}
