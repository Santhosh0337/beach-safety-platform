import {allowWrite} from '../server/policy.js';
import type { VercelRequest,VercelResponse } from '@vercel/node';
import { authenticateClerkRequest } from '../server/auth/clerk.js';
import { getUserAccess } from '../server/auth/roles.js';
import { getDb } from '../server/db/mongodb.js';
import { acknowledge, feed, markRead } from '../server/notifications.js';
import { config, register, subscriptions, validEndpoint } from '../server/push.js';

export default async function handler(req:VercelRequest,res:VercelResponse) {
  res.setHeader('Cache-Control','private, no-store');
  const fail=(code:number,error:string)=>res.status(code).json({error});
  const path = (req.url || '').split('?')[0];
  const match = /^\/api\/notifications\/([a-f0-9]{64})\/acknowledge$/.exec(path);
  if (!match && path!=='/api/notifications') return fail(404,'Update unavailable');
  if (req.method!=='POST' && (match || req.method!=='GET')) return fail(405,'Unsupported method');
  try {
    const session=await authenticateClerkRequest(req);
    const auth=session.status==='signed-in'?session.toAuth():null;
    if(!auth?.isAuthenticated || !auth.userId) return fail(401,'Sign in first');
    if(!allowWrite(req,res,auth.userId,'notifications')) return;
    const user=auth.userId, db=await getDb(), now=new Date();
    const col=subscriptions(db);
    const publicKey=config()?.publicKey ?? null;
    if(req.method==='POST' && !match) {
      if(req.body?.action==='read-all') {
        const {items}=await feed(db,user,await getUserAccess(user),now);
        if(!await markRead(db,items,req.body.ids,now)) return fail(400,'Invalid selection. Refresh the inbox.');
      } else if(req.body?.action==='unsubscribe') await col.deleteOne({_id:user});
      else if(req.body?.action==='subscribe' && publicKey && validEndpoint(req.body.endpoint)) {
        await register(db,user,req.body.endpoint,now);
      } else return fail(400,'Push unavailable or browser provider unsupported.');
      return res.status(200).json({ok:true});
    }
    const result=await feed(db,user,await getUserAccess(user),now);
    if(match) {
      if(!await acknowledge(db,result.items,match[1],now)) return fail(404,'Update changed. Refresh the inbox.');
      return res.status(200).json({ok:true});
    }
    const push=await col.findOne({_id:user,expires:{$gt:now}},{projection:{_id:0,state:1,at:1}});
    if(push?.state==='attempting' && +now-Date.parse(push.at)>30000) push.state='unknown';
    return res.status(200).json({...result,publicKey,push});
  } catch { return fail(503,'Notifications unavailable. Refresh and retry.'); }
}
