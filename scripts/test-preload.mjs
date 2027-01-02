// Loaded only by the Windows test launcher, before the API or CLI imports.
import dns from 'node:dns';
import process from 'node:process';

const env = process.env;
const name = 'beach_safety_phase11b_test';
let valid = false;
try {
  const target = new URL(env.MONGODB_URI);
  valid = env.MONGODB_DB_NAME === name &&
    target.protocol === 'mongodb+srv:' && target.username === 'alai_test_app' &&
    !!target.password && target.pathname === '/' + name &&
    target.searchParams.get('authSource') === 'admin' &&
    ![...target.searchParams.keys()].some(key => /^(tls|ssl)/i.test(key) &&
      !(/^(tls|ssl)$/i.test(key) && target.searchParams.get(key)==='true')) &&
    env.NODE_TLS_REJECT_UNAUTHORIZED !== '0';
} catch { /* Do not print the connection string. */ }
if (!valid) throw new Error('Expected the Alai test database and verified TLS. Startup stopped.');
if (env.ALAI_TEST_PUBLIC_DNS === '1') {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
  console.log('Test process using Google and Cloudflare DNS for SRV/TXT queries.');
}
console.log('Alai test target:', name);
