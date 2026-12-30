import 'dotenv/config';
import { getDb, closeMongoClient } from '../server/db/mongodb.js';
import { runUpdates } from '../server/push.js';

try {
  await runUpdates(await getDb());
} catch {
  console.error('Update check failed. Check database connectivity and index permissions.');
  process.exitCode = 1;
} finally {
  await closeMongoClient();
}
