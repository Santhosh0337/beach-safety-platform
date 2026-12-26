import { ObjectId } from 'mongodb';
import { getDb } from '../db/mongodb.js';
import type { HazardInput, HazardRecord, HazardStatus, HazardTransition } from '../../shared/hazards.js';

type Entry = { action: 'create' | 'verify' | 'resolve'; at: Date; actor: string; reason: string };
type HazardDocument = Omit<HazardInput, 'observedAt' | 'expiresAt'> & {
  _id: ObjectId; observedAt: Date; expiresAt: Date; status: HazardStatus; version: number;
  createdAt: Date; updatedAt: Date; verifiedAt: Date | null; resolvedAt: Date | null; history: Entry[];
};
const stores = { hazard: 'hazard_registry', incident: 'incident_registry', advisory: 'advisory_registry' };
type Kind = keyof typeof stores;
async function collection(kind: Kind) {
  return (await getDb()).collection<HazardDocument>(stores[kind]);
}
const LIMIT = 100;
function serialize(row: HazardDocument): HazardRecord {
  return {
    id: row._id.toHexString(), beachId: row.beachId, title: row.title, category: row.category, severity: row.severity,
    description: row.description, evidenceSource: row.evidenceSource, evidenceReference: row.evidenceReference,
    observedAt: row.observedAt.toISOString(), expiresAt: row.expiresAt.toISOString(), status: row.status, version: row.version,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    verifiedAt: row.verifiedAt?.toISOString() ?? null, resolvedAt: row.resolvedAt?.toISOString() ?? null,
    history: row.history.map(({ action, at, reason }) => ({ action, at: at.toISOString(), reason })),
  };
}

export async function listHazards(beachId: string, allowed: readonly string[], now: Date, kind: Kind = 'hazard') {
  const rows = await (await collection(kind)).find({ beachId: { $eq: beachId, $in: [...allowed] } })
    .sort({ updatedAt: -1, _id: -1 }).limit(LIMIT + 1).toArray();
  return { hazards: rows.slice(0, LIMIT).map(serialize), truncated: rows.length > LIMIT, asOf: now.toISOString() };
}
export async function createHazard(input: HazardInput, actor: string, allowed: readonly string[], now: Date, kind: Kind = 'hazard') {
  if (!allowed.includes(input.beachId)) throw new Error('Out of scope');
  const row: HazardDocument = {
    ...input, _id: new ObjectId(), observedAt: new Date(input.observedAt), expiresAt: new Date(input.expiresAt),
    status: 'draft', version: 1, createdAt: now, updatedAt: now, verifiedAt: null, resolvedAt: null,
    history: [{ action: 'create', at: now, actor, reason: 'Draft created' }],
  };
  await (await collection(kind)).insertOne(row);
  return serialize(row);
}
export async function transitionHazard(input: HazardTransition, actor: string, allowed: readonly string[], now: Date, kind: Kind = 'hazard') {
  const col = await collection(kind);
  const scope = { _id: new ObjectId(input.id), beachId: { $in: [...allowed] } };
  const status: HazardStatus = input.action === 'verify' ? 'verified' : 'resolved';
  const filter = input.action === 'verify'
    ? { ...scope, version: input.version, status: 'draft' as const, expiresAt: { $gt: now } }
    : { ...scope, version: input.version, status: { $in: ['draft', 'verified'] as HazardStatus[] } };
  const row = await col.findOneAndUpdate(filter, {
    $set: { status, updatedAt: now, ...(input.action === 'verify' ? { verifiedAt: now } : { resolvedAt: now }) },
    $inc: { version: 1 },
    $push: { history: { action: input.action, actor, at: now, reason: input.reason } },
  }, { returnDocument: 'after' });
  if (row) return { kind: 'ok' as const, hazard: serialize(row) };
  // Don't disclose another region's record existence.
  const existing = await col.findOne(scope, { projection: { _id: 1 } });
  return { kind: existing ? 'conflict' as const : 'not-found' as const };
}
