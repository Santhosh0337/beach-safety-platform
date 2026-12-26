import {afterEach,it,expect,vi} from 'vitest';
vi.mock("../server/db/mongodb",()=>({getDb:vi.fn()}));
import {weather,windReading} from '../server/coast';
const units={wind_speed_10m:'km/h',wind_gusts_10m:'km/h'};
const now=Math.floor(Date.now()/1000);
const data={hourly_units:units,hourly:{time:[now-3601,now-60,now+60],wind_speed_10m:[10,9,20],wind_gusts_10m:[11,14,21]}};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()});
it('labels recent hourly fallback and skips future values',()=>{
  expect(windReading(data,now*1000)).toMatchObject({hourly:true,wind:9,gust:14});
  expect(windReading(data,(now+4000)*1000)).toBeNull();
  expect(windReading({...data,hourly_units:{}},now*1000)).toBeNull();
});
it('prioritizes valid current data',()=>{
  expect(windReading({...data,current_units:units,current:{time:now,wind_speed_10m:0,wind_gusts_10m:1}},now*1000)?.wind).toBe(0);
});
it('shares concurrent retries and caches recovered forecasts',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  const fetch=vi.fn().mockResolvedValueOnce(new Response(null,{status:503})).mockResolvedValueOnce(Response.json(data));
  vi.stubGlobal('fetch',fetch);
  const beach={id:'fixture',lat:12,lng:80};
  const results=await Promise.all([weather(beach),weather(beach)]);
  expect(results[0]?.wind).toBe(9);
  expect(await weather(beach)).toEqual(results[1]);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('backs off on quota errors',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  const fetch=vi.fn().mockResolvedValue(new Response(null,{status:429}));
  vi.stubGlobal('fetch',fetch);
  const beach={id:'limited',lat:12,lng:80};
  expect(await weather(beach)).toBeNull();
  expect(await weather(beach)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});
