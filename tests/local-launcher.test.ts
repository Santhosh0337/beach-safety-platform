import {spawnSync} from 'node:child_process';
import {expect,it} from 'vitest';

function run(name:string,enabled:boolean,extra='') {
  return spawnSync(process.execPath,['--import','./scripts/test-preload.mjs','--input-type=module','-e',
    "import dns from 'node:dns'; console.log('ready',dns.getServers().join(','))"],{
    encoding:'utf8',env:{...process.env,ALAI_TEST_PUBLIC_DNS:enabled?'1':'0',
      NODE_TLS_REJECT_UNAUTHORIZED:'1',MONGODB_DB_NAME:name,
      MONGODB_URI:'mongodb+srv://alai_test_app:fixture@example.invalid/beach_safety_phase11b_test?authSource=admin'+extra}
  });
}
it('stops before startup on database mismatch or unsafe TLS options',()=>{
  for(const result of [run('beach_safety',true),run('beach_safety_phase11b_test',true,'&tls=false')]){
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Startup stopped');
    expect(result.stderr).not.toContain('fixture');
    expect(result.stdout).not.toContain('ready');
  }
});
it('selects public resolvers only on opt-in',()=>{
  const name='beach_safety_phase11b_test';
  expect(run(name,true).stdout).toContain('ready 8.8.8.8,1.1.1.1');
  const normal=run(name,false);
  expect(normal.status).toBe(0);
  expect(normal.stdout).not.toContain('Google');
});
