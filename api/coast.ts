import {allowWrite} from '../server/policy.js';
import type { VercelRequest,VercelResponse } from '@vercel/node';
import { ObjectId } from 'mongodb';
import { authenticateClerkRequest } from '../server/auth/clerk.js';
import { getUserAccess } from '../server/auth/roles.js';
import { authorizedBeachIds } from '../shared/access.js';
import { BEACHES,getBeach } from '../shared/geo/beaches.js';
import { getZonesForBeach } from '../shared/geo/zones.js';
import { getShoreline } from '../shared/geo/shoreline.js';
import { getDb } from '../server/db/mongodb.js';
import { noticeInput } from '../shared/notices.js';
import { weather } from '../server/coast.js';

export default async function handler(req:VercelRequest,res:VercelResponse){
  res.setHeader('Cache-Control','no-store');
  const fail=(code:number,error:string)=>res.status(code).json({error});
  try{
    if(!['GET','POST','PATCH'].includes(req.method??'')) return fail(405,'Unsupported method');
    const params=new URL(req.url??'/','http://localhost').searchParams;
    if(req.method==='GET'&&!params.has('beachId')) return res.status(200).json({beaches:BEACHES.filter(b=>b.active)});
    const beach=getBeach(params.get('beachId')??'');
    if(!beach?.active) return fail(400,'Unknown beach');
    const beachId=beach.id;
    if(req.method==='GET'){
      const db=await getDb(), col=db.collection('public_notices');
      const notices=await col.find({beachId,withdrawn:false,expires:{$gt:new Date()}}).sort({issued:-1}).toArray();
      const history=await db.collection('assessment_history').find({'assessment.beachId':beachId}).sort({time:-1}).limit(12).toArray();
      const line=getShoreline(beachId);
      return res.status(200).json({beach,zones:getZonesForBeach(beachId,{includeSimulated:false}),
        coastline:line?.source==='osm-coastline'?{type:'LineString',coordinates:line.points,attribution:'OpenStreetMap contributors (ODbL), derived outline'}:null,
        notices:notices.map(({_id,topic,title,source,issued,expires})=>({id:_id.toString(),topic,title,source,issued,expires})),
        history:history.map(({assessment,time})=>({time,level:assessment.level,reasons:assessment.reasons})),weather:await weather(beach)});
    }
    const session=await authenticateClerkRequest(req);
    const auth=session.status==='signed-in'?session.toAuth():null;
    if(!auth?.isAuthenticated||!auth.userId) return fail(401,'Sign in first');
    if(!allowWrite(req,res,auth.userId,'coast')) return;
    const actor=auth.userId;
    if(!authorizedBeachIds(await getUserAccess(actor)).includes(beachId)||
      !process.env.ADMIN_CLERK_USER_IDS?.split(',').map(s=>s.trim()).includes(actor)) return fail(403,'Publishing requires both administrator and regional authority permissions.');
    const col=(await getDb()).collection('public_notices');
    if(req.method==='POST'){
      const input=noticeInput(req.body??{},Date.now());
      if(!input) return fail(400,'Confirm the source, title and expiry within 30 days.');
      await col.insertOne({...input,beachId,issued:new Date(),actor,withdrawn:false});
      return res.status(201).json({saved:true});
    }
    const id=req.body?.id;
    if(typeof id!=='string'||!/^[a-f0-9]{24}$/.test(id)) return fail(400,'Invalid notice');
    const result=await col.updateOne({_id:new ObjectId(id),beachId,withdrawn:false},{$set:{withdrawn:true,withdrawnBy:actor,withdrawnAt:new Date()}});
    if(!result.matchedCount) return fail(409,'Notice no longer available');
    return res.status(200).json({saved:true});
  }catch{return fail(503,'Coastal information unavailable');}
}
