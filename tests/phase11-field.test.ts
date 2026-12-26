import {describe,it,expect,vi,afterEach} from 'vitest';
import {ObjectId} from 'mongodb';
import {actions,point,present,newJob,changeStage,type Job} from '../server/field';
import {analyze,extract} from '../server/assistant';
import {noticeInput} from '../shared/notices';
import {assessBeachRisk} from '../server/risk/engine';
import {buildLiveIndicatorZone,displayLevel} from '../shared/geo/zones';
vi.mock('../server/db/mongodb',()=>({getDb:vi.fn()}));
import {weatherData} from '../server/coast';
const now=new Date('2026-12-22T12:00:00Z');
const user='user_guard';
const guard={role:'lifeguard' as const,authorityScope:null};
const fisher={role:'fisherman' as const,authorityScope:null};
const admin={role:'authority' as const,authorityScope:['TN']};
const job:Job={_id:new ObjectId(),beachId:'marina-chennai',type:'missing',stage:'assigned',owner:'private',guard:user,priority:'Urgent',landmark:'Shoreline',updated:now,version:1,purgeAt:now,history:[{at:now,actor:'secret',action:'assign',observation:'restricted'}]};
describe('Exercises',()=>{
  it('rejects unconfirmed exercises and strips identifiers',()=>{
    const input={type:'missing',landmark:'Shoreline',name:'private'};
    expect(newJob(input,'tourist',now)).toBeUndefined();
    expect(newJob({...input,simulated:true},'tourist',now)).not.toHaveProperty('name');
    expect(newJob({...input,simulated:true},'lifeguard',now)).toBeUndefined();
  });
  it('enforces both assignment and sequence',()=>{
    expect(actions(job,'other',guard,now)).toEqual([]);
    expect(actions(job,user,guard,now)).not.toContain('resolve');
    let item=job;
    for(const step of ['acknowledge','en-route','on-scene','resolve']){
      expect(actions(item,user,guard,now)).toContain(step);
      item={...item,stage:changeStage(item,step)};
    }
    expect(item.stage).toBe('resolved');
    expect(actions(item,user,guard,now)).toEqual([]);
    expect(actions(item,'admin',admin,now)).toEqual([]);
  });
  it('enforces regional assignment',()=>{
    expect(actions(job,'admin',admin,now)).toContain('assign');
    expect(actions(job,'admin',{...admin,authorityScope:['KL']},now)).toEqual([]);
    expect(actions({...job,stage:'escalated'},user,guard,now)).toEqual([]);
  });
  it('does not return IDs or private notes to reporter',()=>{
    const result=JSON.stringify(present(job,'private',{role:'tourist',authorityScope:null},now));
    expect(result).not.toMatch(/secret|private|restricted|user_guard/);
  });
  it('requires consent and valid coordinates',()=>{
    expect(point({lat:10,lng:11},now)).toBeUndefined();
    expect(point({lat:91,lng:11,consent:true},now)).toBeUndefined();
    expect(point({lat:10.12345,lng:11,consent:true},now)?.lat).toBe(10.12);
  });
  it('checks trip dates and overdue return',()=>{
    const input={type:'trip',simulated:true,departure:now.toISOString(),due:new Date(+now+5000).toISOString()};
    expect(newJob(input,'tourist',now)).toBeUndefined();
    expect(newJob({...input,due:input.departure},'fisherman',now)).toBeUndefined();
    const trip={...job,...newJob(input,'fisherman',now)!,point:{lat:10,lng:10,at:now}};
    expect(actions(trip,'private',fisher,now)).toContain('share');
    expect(actions(trip,'other',fisher,now)).toEqual([]);
    const late=present(trip,'private',fisher,new Date(+now+3600001));
    expect(late.overdue).toBe(true);
    expect(late.point).toBeUndefined();
    expect(late.actions).toEqual(['return','revoke']);
    expect(present({...trip,stage:'returned'},'private',fisher,now).point).toBeUndefined();
  });
});
describe('Grounded extraction',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it.each([[],[2],[-1],[1,1],[0.5],['0']].map(indices=>({indices})))('rejects invalid indices %j', ({indices})=>{
    expect(extract({category:'other',sentences:indices},['a','b'])).toBeNull();
  });
  it('rejects extra claims and unknown categories',()=>{
    expect(extract({category:'safe',sentences:[0]},['a'])).toBeNull();
    expect(extract({category:'other',sentences:[0],instruction:'go'},['a'])).toBeNull();
  });
  it('returns source sentences in original order',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'{"category":"other","sentences":[1,0]}'}]}]})}));
    expect(await analyze('First. Second. Third.','test','test')).toEqual({category:'other',summary:'First. Second.'});
  });
  it('surfaces quota exhaustion',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue({status:429}));
    expect(await analyze('Test','test','test')).toBe('limited');
  });
});
describe('Evidence',()=>{
  const notice={topic:'Closure',title:'Fixture',source:'https://example.gov.in/test',expires:new Date(+now+1000).toISOString(),confirm:true};
  it('validates public source and validity window',()=>{
    expect(noticeInput(notice,+now)).toBeDefined();
    for(const bad of [{source:'https://gov.in.example.org'},{expires:now.toISOString()},{confirm:false},{topic:'Safe'}])
      expect(noticeInput({...notice,...bad},+now)).toBeUndefined();
  });
  it('requires fresh weather and expected units',()=>{
    const body={current:{wind_speed_10m:9,wind_gusts_10m:13,time:+now/1000},current_units:{wind_speed_10m:'km/h',wind_gusts_10m:'km/h'}};
    expect(weatherData(body,+now)?.wind).toBe(9);
    expect(weatherData(body,+now+3600001)).toBeNull();
    expect(weatherData({...body,current_units:{}},+now)).toBeNull();
  });
  it('keeps yellow distinct on mapped geometry and fails closed for invalid evidence',()=>{
    const input={beachId:'marina-chennai',evidenceStatus:'available' as const,waveHeightM:1,modelAgeSeconds:20,wavePeriodSeconds:8,waveDirectionDegrees:10,windWaveHeightM:0.2};
    const a=assessBeachRisk(input);
    expect(a.level).toBe('yellow');
    expect(displayLevel(buildLiveIndicatorZone(input.beachId,{...a,modelTime:now.toISOString()})!).level).toBe('yellow');
    expect(assessBeachRisk({...input,waveDirectionDegrees:370}).level).toBe('gray');
    expect(assessBeachRisk({...input,officialClosureConfirmed:true}).level).toBe('red');
  });
});
