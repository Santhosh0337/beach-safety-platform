import { createPrivateKey, createPublicKey, sign, randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import type { Updates } from '../shared/notifications.js';
import { ensureIndexes, feed, markOverdue } from './notifications.js';
import { getUserAccess } from './auth/roles.js';

type Subscription = NonNullable<Updates['push']> & {
  _id:string; endpoint:string; revision:string; expires:Date; cursor:Date;
};
export const subscriptions = (db:Db) => db.collection<Subscription>('push_subscriptions');

export function config() {
  try {
    const subject = process.env.ALAI_PUSH_CONTACT;
    if (!subject || !/^mailto:[^\s@]+@[^\s@]+$/.test(subject)) return null;
    const key = createPrivateKey({key:JSON.parse(process.env.ALAI_PUSH_JWK || ''),format:'jwk'});
    const {x,y,crv} = createPublicKey(key).export({format:'jwk'});
    if (crv!=='P-256'||!x||!y) return null;
    const publicKey = Buffer.concat([Buffer.from([4]),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64url');
    return {subject,key,publicKey};
  } catch { return null; }
}

export function validEndpoint(endpoint:unknown): endpoint is string {
  if (typeof endpoint!=='string'||endpoint.length>2048) return false;
  return /^https:\/\/(?:fcm\.googleapis\.com\/fcm\/send|updates\.push\.services\.mozilla\.com\/wpush\/v[12]|web\.push\.apple\.com)\/[a-zA-Z0-9_:=-]{16,}$/.test(endpoint);
}

export async function register(db:Db,user:string,endpoint:string,now:Date) {
  const col = subscriptions(db);
  await col.replaceOne({_id:user},{
    endpoint,revision:randomUUID(),expires:new Date(+now+30*86400000),
    cursor:now,at:now.toISOString(),state:'waiting'
  },{upsert:true});
}

// Payload-free Web Push. The browser displays only the static service worker message.
export async function sendPing(endpoint:string, keys:NonNullable<ReturnType<typeof config>>) {
  if (!validEndpoint(endpoint)) return 'failed';
  const encode = (obj:object)=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  const claims = {aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:keys.subject};
  const input = encode({typ:'JWT',alg:'ES256'})+'.'+encode(claims);
  const signature = sign('sha256',Buffer.from(input),{key:keys.key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  try {
    const response = await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{TTL:'120',Authorization:'vapid t='+input+'.'+signature+', k='+keys.publicKey}});
    if (response.status===404 || response.status===410) return 'expired';
    return response.ok ? 'accepted' : 'failed';
  } catch { return 'unknown'; }
}

async function notify(db:Db, sub:Subscription, keys:NonNullable<ReturnType<typeof config>>) {
  const access = await getUserAccess(sub._id);
  const now = new Date();
  const {items} = await feed(db,sub._id,access,now);
  const newest = items.find(item=>!item.acknowledged && Date.parse(item.at)>+sub.cursor);
  if (!newest) return;
  const col = subscriptions(db);
  // Claim a batch once across concurrent workers. Never retry an ambiguous send.
  const revision = randomUUID();
  const result = await col.updateOne({_id:sub._id,revision:sub.revision,expires:{$gt:now}},
    {$set:{cursor:new Date(newest.at),revision,state:'attempting',at:now.toISOString()}});
  if (!result.modifiedCount) return;
  const state = await sendPing(sub.endpoint,keys);
  await col.updateOne({_id:sub._id,revision},{$set:{state,at:new Date().toISOString(),
    ...(state==='expired'?{endpoint:''}:{})}});
}

let indexed = false;
export async function runUpdates(db:Db) {
  const now = new Date();
  await markOverdue(db,now);
  if (!indexed) { await ensureIndexes(db); indexed=true; }
  const keys = config();
  if (!keys) return;
  for await (const sub of subscriptions(db).find({expires:{$gt:now},state:{$ne:'expired'}})) {
    try { await notify(db,sub,keys); }
    catch { console.warn('Alai push check failed. Will check again next cycle.'); }
  }
}
