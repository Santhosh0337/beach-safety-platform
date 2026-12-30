import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {generateKeyPairSync,verify} from 'node:crypto';
import type {VercelRequest,VercelResponse} from '@vercel/node';
import {ObjectId,type Db} from 'mongodb';
import type {Job} from '../server/field';
import type {Updates} from '../shared/notifications';
const mock=vi.hoisted(()=>({session:vi.fn(),access:vi.fn(),db:vi.fn()}));
vi.mock('../server/auth/clerk',()=>({authenticateClerkRequest:mock.session}));
vi.mock('../server/auth/roles',()=>({getUserAccess:mock.access}));
vi.mock('../server/db/mongodb',()=>({getDb:mock.db}));
import handler from '../api/notifications';
import {exercise,scope,markOverdue} from '../server/notifications';
import {config,sendPing,validEndpoint,runUpdates} from '../server/push';

const now = new Date();
const trip = {_id:new ObjectId(),beachId:'marina-chennai',stage:'active',type:'trip',
  updated:new Date(+now-10000),due:now,owner:'a',point:{lat:1,lng:2,at:now}} as Job;
const endpoint='https://fcm.googleapis.com/fcm/send/abcdefghijklmnopqrstuvwxyz';
const saved=new Set<string>();
const bulkWrite=vi.fn(),write=vi.fn(), many=vi.fn(), claim=vi.fn();
const fetchMock=vi.fn();
const db={collection:(name:string)=>({
  find:()=>({
    async *[Symbol.asyncIterator]() { yield {_id:'a',endpoint,revision:'v1',cursor:new Date(+now-20000)}; },
    sort(){return this;},limit(){return this;},
    toArray:async()=>name==='field_exercises'?[trip]:name==='notifications'?[...saved].map(_id=>({_id})):
      name==='hazard_reports'?[{_id:'report',status:'submitted',updatedAt:now,beachId:trip.beachId,description:'private text'}]:
      name==='public_notices'?[{_id:'notice',topic:'Closure',issued:now,beachId:trip.beachId}]:[]
  }),
  bulkWrite,findOne:async()=>null,updateOne:name==='notifications'?write:claim,updateMany:many,createIndex:vi.fn()
})} as unknown as Db;
const root='/api/notifications';
async function call(url=root,method='GET',body:unknown={}){
  const res={code:0,data:{} as Updates,setHeader:vi.fn(),status(n:number){this.code=n;return this;},
    json(data:Updates){this.data=data;}};
  await handler({url,method,body} as VercelRequest,res as unknown as VercelResponse);
  return res;
}
beforeEach(()=>{
  vi.resetAllMocks();
  saved.clear();
  mock.db.mockResolvedValue(db);
  mock.session.mockResolvedValue({status:'signed-in',toAuth:()=>({isAuthenticated:true,userId:'a'})});
  mock.access.mockResolvedValue({role:'fisherman',authorityScope:null});
  write.mockImplementation(({_id})=>saved.add(_id));
  vi.stubGlobal('fetch',fetchMock);
  vi.stubEnv('ALAI_PUSH_JWK','');
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('requires sign-in before reading any updates',async()=>{
  mock.session.mockResolvedValue({status:'signed-out'});
  expect((await call()).code).toBe(401);
  expect(mock.db).not.toHaveBeenCalled();
});
it('restricts exercises and reports at query time',()=>{
  for(const role of ['tourist','fisherman'] as const) {
    const s=scope('a',{role,authorityScope:null});
    expect(s.exercises).toEqual({owner:'a'});
    expect(s.reports).toEqual({submittedBy:'a'});
  }
  expect(scope('b',{role:'lifeguard',authorityScope:null}).exercises).toEqual({guard:'b',type:{$in:['sos','missing']}});
  const denied=scope('c',{role:'authority',authorityScope:null});
  expect(denied.reports).toEqual({beachId:{$in:[]}});
  const allowed=scope('c',{role:'authority',authorityScope:['TN']});
  expect(allowed.exercises).toMatchObject({beachId:{$in:expect.arrayContaining(['marina-chennai'])}});
  expect(allowed.notices).toEqual(allowed.exercises);
});
it('changes the receipt at due time and clears urgency on return',()=>{
  const early=exercise('a',trip,new Date(+now-1));
  const late=exercise('a',trip,now);
  expect(early.urgent).toBe(false);
  expect(late.urgent).toBe(true);
  expect(late.exerciseId).toBe(String(trip._id));
  expect(late.id).not.toBe(early.id);
  expect(exercise('a',{...trip,updated:new Date(+now+1)},now).id).toBe(late.id);
  expect(exercise('a',{...trip,stage:'returned'},now).urgent).toBe(false);
});
it('marks only unexpired active overdue trips once without changing the stage',async()=>{
  await markOverdue(db,now);
  expect(many).toHaveBeenCalledWith({type:'trip',stage:'active',due:{$lte:now},
    purgeAt:{$gt:now},overdueAt:{$exists:false}},[{$set:{overdueAt:'$due'}}]);
});
it('deduplicates projections, omits private fields and persists acknowledgements',async()=>{
  const r=await call();
  expect(r.code).toBe(200);
  expect(r.setHeader).toHaveBeenCalledWith('Cache-Control','private, no-store');
  expect(r.data.items).toHaveLength(3);
  expect(JSON.stringify(r.data)).not.toMatch(/private text|point|owner|endpoint/);
  const url=root+'/'+r.data.items[0].id+'/acknowledge';
  expect((await call(url,'POST')).code).toBe(200);
  expect((await call(url,'POST')).code).toBe(200);
  expect(saved.size).toBe(1);
  expect((await call()).data.items.filter(i=>i.acknowledged)).toHaveLength(1);
  expect(write.mock.calls[0][2]).toEqual({upsert:true});
});
it('refuses foreign receipts and malformed routes',async()=>{
  expect((await call(root+'/'+exercise('b',trip,now).id+'/acknowledge','POST')).code).toBe(404);
  expect((await call(root+'/bad/acknowledge','POST')).code).toBe(404);
  expect(write).not.toHaveBeenCalled();
});
it('does not leak database errors',async()=>{
  mock.db.mockRejectedValue(Error('private uri'));
  const res=await call();
  expect(res.code).toBe(503);
  expect(JSON.stringify(res.data)).not.toContain('private uri');
});
it('disables push by default and restricts destinations',async()=>{
  expect(config()).toBeNull();
  expect((await call(root,'POST',{action:'subscribe',endpoint})).code).toBe(400);
  expect(validEndpoint(endpoint)).toBe(true);
  for(const bad of ['http://localhost','https://fcm.googleapis.com.example.org/fcm/send/abcdefghijklmnopqrstuvwxyz',
    endpoint+'?redirect=x',endpoint.replace('https','http'),endpoint+'/../x']) expect(validEndpoint(bad)).toBe(false);
});
function keys(){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  vi.stubEnv('ALAI_PUSH_JWK',JSON.stringify(pair.privateKey.export({format:'jwk'})));
  vi.stubEnv('ALAI_PUSH_CONTACT','mailto:dev@example.org');
  return pair.publicKey;
}
it('signs a payload-free request and distinguishes provider acceptance, expiry, rejection and timeout',async()=>{
  const pub=keys();
  const k=config()!;
  fetchMock.mockResolvedValueOnce(new Response(null,{status:201}))
    .mockResolvedValueOnce(new Response(null,{status:410}))
    .mockResolvedValueOnce(new Response(null,{status:429})).mockRejectedValueOnce(Error('timeout'));
  for(const state of ['accepted','expired','failed','unknown']) expect(await sendPing(endpoint,k)).toBe(state);
  const init=fetchMock.mock.calls[0][1];
  expect(init.body).toBeUndefined();
  const [h,p,s]=init.headers.Authorization.slice(8).split(',')[0].split('.');
  expect(verify('sha256',Buffer.from(h+'.'+p),{key:pub,dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url'))).toBe(true);
});
it('does not send when a concurrent scheduler has already claimed the update',async()=>{
  keys();
  claim.mockResolvedValue({modifiedCount:0});
  await runUpdates(db);
  expect(claim).toHaveBeenCalledTimes(1);
  expect(fetchMock).not.toHaveBeenCalled();
});
it('claims a batch and records acceptance without recording device delivery',async()=>{
  keys();
  claim.mockResolvedValue({modifiedCount:1});
  fetchMock.mockResolvedValue(new Response(null,{status:201}));
  await runUpdates(db);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(claim.mock.calls[1][1].$set.state).toBe('accepted');
  expect(claim.mock.calls[1][0].revision).toBe(claim.mock.calls[0][1].$set.revision);
});

it('marks only scoped unread snapshot IDs, leaving newer arrivals and exercises alone',async()=>{
  const [first,second]=(await call()).data.items;
  saved.add(second.id);
  const ids=[first.id,first.id,second.id,'0'.repeat(64)];
  expect((await call(root,'POST',{action:'read-all',ids})).code).toBe(200);
  expect(bulkWrite).toHaveBeenCalledWith([{updateOne:{
    filter:{_id:first.id},update:{$setOnInsert:{acknowledged:expect.any(Date),expires:expect.any(Date)}},upsert:true
  }}]);
  expect(many).not.toHaveBeenCalled();
  expect(claim).not.toHaveBeenCalled();
});
it('rejects malformed, oversized or signed-out bulk requests',async()=>{
  for(const ids of [[],null,['bad'],Array(51).fill('a'.repeat(64))])
    expect((await call(root,'POST',{action:'read-all',ids})).code).toBe(400);
  mock.session.mockResolvedValue({status:'signed-out'});
  expect((await call(root,'POST',{action:'read-all',ids:['a'.repeat(64)]})).code).toBe(401);
  expect(bulkWrite).not.toHaveBeenCalled();
});
