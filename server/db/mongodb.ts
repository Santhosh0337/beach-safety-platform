
import { MongoClient, type Db } from 'mongodb';

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB_NAME;

if (!uri) {
  throw new Error('Missing MONGODB_URI environment variable');
}

if (!dbName) {
  throw new Error('Missing MONGODB_DB_NAME environment variable');
}

declare global {
  // Reuse the connection promise across development reloads and serverless invocations.
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

// Share concurrent callers, but allow a new attempt after a failed connection.
export async function getDb(): Promise<Db> {
  const pending = globalThis._mongoClientPromise ??=
    new MongoClient(uri!, {serverSelectionTimeoutMS: 10000}).connect();
  try {
    return (await pending).db(dbName);
  } catch (error) {
    if (globalThis._mongoClientPromise === pending) globalThis._mongoClientPromise = undefined;
    throw error;
  }
}

export async function closeMongoClient(): Promise<void> {
  const pending = globalThis._mongoClientPromise;
  globalThis._mongoClientPromise = undefined;
  const client = await pending?.catch(() => undefined);
  await client?.close();
}
