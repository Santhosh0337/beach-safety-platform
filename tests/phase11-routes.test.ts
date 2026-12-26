import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import type {VercelRequest,VercelResponse} from '@vercel/node';
import {ObjectId} from 'mongodb';
const mock=vi.hoisted(()=>({session:vi.fn(),access:vi.fn(),db:vi.fn(),role:vi.fn()}));
vi.mock('../server/auth/clerk',()=>({authenticateClerkRequest:mock.session}));
vi.mock('../server/auth/roles',()=>({getUserAccess:mock.access,getRoleCollection:mock.role}));
vi.mock('../server/db/mongodb',()=>({getDb:mock.db}));
import field from '../api/field';
import coast from '../api/coast';
import assist from '../api/assist';
const beachId='marina-chennai';
const find=vi.fn(), findOne=vi.fn(),updateOne=vi.fn(),insertOne=vi.fn();
const col={find,findOne,updateOne,insertOne,createIndex:vi.fn()};
const id=new ObjectId();
const regional={role:'authority',authorityScope:['TN']};
beforeEach(()=>{
 vi.resetAllMocks();
 vi.stubEnv('ADMIN_CLERK_USER_IDS','');
 mock.session.mockResolvedValue({status:'signed-in',toAuth:()=>({userId:'user_me',isAuthenticated:true})});
 mock.access.mockResolvedValue(regional);
 mock.db.mockResolvedValue({collection:()=>col});
 find.mockReturnValue({sort:()=>({limit:()=>({toArray:async()=>[]})})});
});
afterEach(()=>vi.unstubAllEnvs());
async function call(handler:typeof field,method:string,body:unknown={},url='/api/test?beachId='+beachId){
 const res={code:0,data:undefined as unknown,setHeader:vi.fn(),status(n:number){this.code=n;return this;},json(data:unknown){this.data=data;}};
 await handler({url,method,body} as VercelRequest,res as unknown as VercelResponse);
 return res;
}
it('denies unsigned requests before data access',async()=>{
 mock.session.mockResolvedValue({status:'signed-out'});
 for(const handler of [field,coast,assist]) expect((await call(handler,'POST')).code).toBe(401);
 expect(mock.db).not.toHaveBeenCalled();
});
it('limits authority, lifeguard and owner reads at the DB',async()=>{
 mock.access.mockResolvedValueOnce({...regional,authorityScope:['KL']});
 expect((await call(field,'GET')).code).toBe(403);
 expect(find).not.toHaveBeenCalled();
 for(const role of ['tourist','lifeguard','fisherman']){
   mock.access.mockResolvedValue({role,authorityScope:null});
   expect((await call(field,'GET')).code).toBe(200);
   expect(find.mock.calls.at(-2)?.[0]).toMatchObject({beachId,[role==='lifeguard'?'guard':'owner']:'user_me'});
   expect(find.mock.calls.at(-1)?.[0]).toMatchObject({beachId,submittedBy:'user_me'});
 }
});
it('ignores forged status, owner, guard, name and position',async()=>{
 mock.access.mockResolvedValue({role:'tourist',authorityScope:null});
 expect((await call(field,'POST',{type:'missing',simulated:true,landmark:'Shoreline',name:'secret',stage:'resolved',owner:'attacker',guard:'user_guard',point:{lat:1}})).code).toBe(201);
 const row=insertOne.mock.calls[0][0];
 expect(row).toMatchObject({owner:'user_me',stage:'submitted',beachId});
 expect(JSON.stringify(row)).not.toMatch(/secret|attacker|user_guard|point/);
});
it('prevents stale assignments from overwriting current state',async()=>{
 findOne.mockResolvedValue({type:'sos',stage:'submitted',beachId});
 mock.role.mockResolvedValue({findOne:async()=>({role:'lifeguard'})});
 updateOne.mockResolvedValue({matchedCount:0});
 expect((await call(field,'PATCH',{id:id.toString(),version:1,action:'assign',guard:'user_guard'})).code).toBe(409);
 expect(updateOne.mock.calls[0][0]).toMatchObject({version:1,beachId,_id:id});
});
it('requires admin AND region to publish',async()=>{
 expect((await call(coast,'POST')).code).toBe(403);
 vi.stubEnv('ADMIN_CLERK_USER_IDS','user_me');
 mock.access.mockResolvedValueOnce({...regional,authorityScope:['KL']});
 expect((await call(coast,'POST')).code).toBe(403);
 expect((await call(coast,'POST',{topic:'Closure',source:'https://example.gov.in',confirm:true,title:'Fixture only',expires:new Date(Date.now()+60000).toISOString()})).code).toBe(201);
 expect(insertOne).toHaveBeenCalledTimes(1);
});
it('prevents assistant access to exercises and outside-region reports',async()=>{
 vi.stubEnv('GEMINI_API_KEY','test');vi.stubEnv('GEMINI_MODEL','test');
 expect((await call(assist,'POST',{approved:true,id:id.toString(),kind:'missing'})).code).toBe(400);
 expect((await call(assist,'POST',{approved:true,id:id.toString(),kind:'report'})).code).toBe(404);
 expect(findOne.mock.calls[0][0].beachId.$in).not.toContain('rushikonda');
});
it('limits the inbox to assigned beaches and omits coordinates',async()=>{
  const result=await call(field,'GET',{},'/api/field?inbox=1');
  expect(result.code).toBe(200);
  const [scope,options]=find.mock.calls[0];
  expect(scope.beachId.$in).toContain('marina-chennai');
  expect(scope.beachId.$in).not.toContain('rushikonda');
  expect(options.projection).not.toHaveProperty('point');
  expect(options.projection).not.toHaveProperty('owner');
});

const rosterUrl='/api/field?beachId='+beachId+'&roster=1';
it('restricts the roster to authorities with access to this beach',async()=>{
  for(const access of [{role:'tourist'},{role:'fisherman'},{role:'lifeguard'},{...regional,authorityScope:['KL']}]){
    mock.access.mockResolvedValue(access);
    expect((await call(field,'GET',{},rosterUrl)).code).toBe(403);
  }
  expect(mock.role).not.toHaveBeenCalled();
});
it('exposes a staff label without exposing the full Clerk identifier',async()=>{
  const list=vi.fn(()=>({sort:()=>({toArray:async()=>[
    {_id:id,displayName:'North desk',clerkUserId:'user_private123456'}
  ]})}));
  mock.role.mockResolvedValue({find:list});
  const response=await call(field,'GET',{},rosterUrl);
  expect(list).toHaveBeenCalledWith({role:'lifeguard'},expect.anything());
  expect(response.data).toEqual([{id:id.toString(),label:'North desk · 123456'}]);
});
it('rechecks eligibility when assigning a roster selection',async()=>{
  const lookup=vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({clerkUserId:'user_guard'});
  mock.role.mockResolvedValue({findOne:lookup});
  findOne.mockResolvedValue({type:'missing',stage:'escalated',beachId});
  const payload={action:'assign',version:2,id:id.toString(),guardId:new ObjectId().toString()};
  expect((await call(field,'PATCH',payload)).code).toBe(409);
  expect(updateOne).not.toHaveBeenCalled();
  updateOne.mockResolvedValue({matchedCount:1});
  expect((await call(field,'PATCH',payload)).code).toBe(200);
  expect(lookup).toHaveBeenCalledWith({_id:new ObjectId(payload.guardId),role:'lifeguard'});
  expect(updateOne.mock.calls[0][1].$set.guard).toBe('user_guard');
});
