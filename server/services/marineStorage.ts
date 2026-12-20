
import type { Collection } from 'mongodb';
import { getDb } from '../db/mongodb.js';
import type { MarineConditions } from '../types/marine.js';

const COLLECTION_NAME = 'marine_observations';

export interface StoredMarineConditions extends MarineConditions {
  _id?: import('mongodb').ObjectId;
  storedAt: Date;
}

let indexReady: Promise<unknown> | undefined;

async function getCollection(): Promise<
  Collection<StoredMarineConditions>
> {
  const db = await getDb();
  const collection = db.collection<StoredMarineConditions>(COLLECTION_NAME);

  // Records are always read per beach and source, newest first. Best effort: a failure here must
  // not stop forecasts from being served.
  indexReady ??= collection
    .createIndex({ beachId: 1, source: 1, fetchedAt: -1 })
    .catch(() => undefined);
  await indexReady;

  return collection;
}

export async function storeMarineConditions(
  conditions: MarineConditions,
): Promise<void> {
  const collection = await getCollection();

  await collection.insertOne({
    ...conditions,
    storedAt: new Date(),
  });
}

export async function getLatestMarineConditions(
  beachId: string,
): Promise<StoredMarineConditions | null> {
  const collection = await getCollection();

  // Filtering by beach id AND source keeps every beach's records apart.
  return collection.findOne(
    { beachId, source: 'open-meteo-marine' },
    {
      sort: { fetchedAt: -1 },
    },
  );
}
