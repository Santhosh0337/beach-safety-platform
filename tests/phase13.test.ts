import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import express from 'express';
import {once} from 'node:events';
import type {Server} from 'node:http';
import type {VercelRequest,VercelResponse} from '@vercel/node';
import {protect,safeError} from '../server/http';
import {allowWrite,budget,origins,validJson} from '../server/policy';

const site='https://beach-safety-platform.vercel.app';
let server:Server,base:string;
beforeAll(async()=>{
  const app=express();
  protect(app);
  app.all('/test',(_req,res)=>{res.json({ok:true});});
  app.use(safeError);
  server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  if(!address || typeof address==='string') throw Error('No port');
  base='http://127.0.0.1:'+address.port+'/test';
});
afterAll(()=>{server.close();server.closeAllConnections();});

it('limits production origins to exact secure hosts',()=>{
  const env={RENDER:'true',CORS_ALLOWED_ORIGINS:'*,null,http://localhost:5173, https://demo.example/,http://other.example,https://demo.example/path'};
  expect(origins(env)).toEqual([site,'https://demo.example']);
  expect(origins({NODE_ENV:'development'})).toContain('http://localhost:5173');
});
it('allows preflight from the frontend and exposes retry timing',async()=>{
  const r=await fetch(base,{method:'OPTIONS',headers:{origin:site}});
  expect(r.status).toBe(204);
  expect(r.headers.get('access-control-allow-origin')).toBe(site);
  expect(r.headers.get('vary')).toContain('Origin');
  expect(r.headers.get('access-control-expose-headers')).toContain('Retry-After');
});
it('rejects unknown origins and ambiguous query parameters',async()=>{
  expect((await fetch(base,{headers:{origin:'https://other.invalid'}})).status).toBe(403);
  expect((await fetch(base+'?kind=a&kind=b')).status).toBe(400);
  expect((await fetch(base+'?q='+'x'.repeat(2100))).status).toBe(414);
});
it('accepts JSON writes with private response headers',async()=>{
  const r=await fetch(base,{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{"action":"read-all","ids":["a"]}'});
  expect(r.status).toBe(200);
  expect(r.headers.has('x-powered-by')).toBe(false);
  expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  expect(r.headers.get('cache-control')).toContain('no-store');
});
it.each([
  ['text/plain','private fixture',415],
  ['application/json','{"private fixture":',400],
  ['application/json','[]',400],
  ['application/json','{"nested":{"$bad":true}}',400],
  ['application/json','{"value":"'+'x'.repeat(33000)+'"}',413]
] as const)('returns safe errors for %s (#%#)',async(type,body,code)=>{
  const r=await fetch(base,{method:'POST',headers:{'Content-Type':type,origin:site},body});
  expect(r.status).toBe(code);
  expect(r.headers.get('access-control-allow-origin')).toBe(site);
  expect(await r.text()).not.toContain('private fixture');
});
it('bounds JSON complexity and accepts normal role scopes',()=>{
  expect(validJson({authorityScope:['TN','KL']})).toBe(true);
  expect(validJson({ids:Array(101).fill(1)})).toBe(false);
  expect(validJson({a:{b:{c:{d:{e:{f:{g:1}}}}}}})).toBe(false);
  expect(validJson({n:Infinity})).toBe(false);
});
it('separates buckets, caps retained keys and resets on rollover',()=>{
  const take=budget(2);
  expect(take('a',1,59000)).toBe(0);
  expect(take('a',1,59001)).toBe(1);
  expect(take('b',1,59002)).toBe(0);
  expect(take('c',1,59003)).toBe(1);
  expect(take('a',1,60000)).toBe(0);
});
it('limits repeated writes without denying reads or other users',()=>{
  const req={method:'POST',body:{}} as VercelRequest;
  const res={setHeader:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()} as unknown as VercelResponse;
  vi.spyOn(Date,'now').mockReturnValue(10000);
  try {
    for(let i=0;i<12;i++) expect(allowWrite(req,res,'a','admin')).toBe(true);
    expect(allowWrite(req,res,'a','admin')).toBe(false);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After','50');
    expect(allowWrite(req,res,'b','admin')).toBe(true);
    req.method='GET';
    expect(allowWrite(req,res,'a','admin')).toBe(true);
  } finally {vi.restoreAllMocks();}
});
