import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import type {VercelRequest} from '@vercel/node';
const verify=vi.hoisted(()=>vi.fn());
vi.mock('@clerk/backend',()=>({createClerkClient:()=>({authenticateRequest:verify})}));
beforeAll(()=>{
  vi.stubEnv('CLERK_SECRET_KEY','test');
  vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY','test');
});
afterAll(()=>vi.unstubAllEnvs());
async function check(headers:Record<string,string>){
  const {authenticateClerkRequest}=await import('../server/auth/clerk');
  return authenticateClerkRequest({headers,method:'GET'} as VercelRequest);
}
it('rejects cookie-only, malformed and disallowed origin requests',async()=>{
  for(const headers of [{cookie:'session=fixture'},{authorization:'Basic fixture'},
    {origin:'https://untrusted.invalid',authorization:'Bearer a.b.c'}] as Record<string,string>[])
    expect((await check(headers)).status).toBe('signed-out');
  expect(verify).not.toHaveBeenCalled();
});
it('passes the bearer alone to Clerk with authorized parties and session-only verification',async()=>{
  verify.mockResolvedValueOnce({status:'signed-out'});
  await check({authorization:'Bearer a.b.c',cookie:'private',host:'ignored.invalid'});
  const [request,options]=verify.mock.calls[0];
  expect(request.headers.get('authorization')).toBe('Bearer a.b.c');
  expect(request.headers.has('cookie')).toBe(false);
  expect(options.acceptsToken).toBe('session_token');
  expect(options.authorizedParties).toContain('https://beach-safety-platform.vercel.app');
});
