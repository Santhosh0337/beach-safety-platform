import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ObjectId } from 'mongodb';
import type { HazardInput } from '../shared/hazards';
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('../server/db/mongodb', () => ({ getDb }));
import { createHazard, listHazards, transitionHazard } from '../server/hazards/registry';
const id = '507f1f77bcf86cd799439011';
const now = new Date('2026-12-20T12:00:00.000Z');
const allowed = ['marina-chennai'];
const input: HazardInput = { beachId: 'marina-chennai', title: 'Test inspection', category: 'other', severity: 'high',
  description: 'Test registry record only.', evidenceSource: 'Test source', evidenceReference: 'TEST-01',
  observedAt: '2026-12-20T10:00:00.000Z', expiresAt: '2026-12-21T12:00:00.000Z' };
describe('hazard storage', () => {
  const col = { insertOne: vi.fn(), find: vi.fn(), findOne: vi.fn(), findOneAndUpdate: vi.fn() };
  beforeEach(() => { vi.resetAllMocks(); getDb.mockResolvedValue({ collection: () => col }); });
  it('writes drafts only and stores actor in history, not response', async () => {
    const result = await createHazard(input, 'user_real', allowed, now);
    expect(col.insertOne).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', version: 1,
      history: [{ action: 'create', at: now, actor: 'user_real', reason: 'Draft created' }] }));
    expect(result.status).toBe('draft');
    expect(JSON.stringify(result)).not.toContain('user_real');
    await expect(createHazard({ ...input, beachId: 'rushikonda' }, 'user_real', allowed, now)).rejects.toThrow();
    expect(col.insertOne).toHaveBeenCalledTimes(1);
  });
  it('filters the list by both exact beach and allowed scope before limit', async () => {
    const cursor = { sort: vi.fn(), limit: vi.fn(), toArray: vi.fn().mockResolvedValue([]) };
    cursor.sort.mockReturnValue(cursor); cursor.limit.mockReturnValue(cursor); col.find.mockReturnValue(cursor);
    expect(await listHazards('marina-chennai', allowed, now)).toEqual({ hazards: [], truncated: false, asOf: now.toISOString() });
    expect(col.find).toHaveBeenCalledWith({ beachId: { $eq: 'marina-chennai', $in: allowed } });
    expect(cursor.limit).toHaveBeenCalledWith(101);
  });
  it('requires scope, draft status, matching version and fresh expiry in atomic verify', async () => {
    col.findOneAndUpdate.mockResolvedValue(null); col.findOne.mockResolvedValue(null);
    const result = await transitionHazard({ id, action: 'verify', version: 1, reason: 'Evidence reviewed' }, 'user_real', allowed, now);
    const filter = { _id: new ObjectId(id), beachId: { $in: allowed } };
    expect(col.findOneAndUpdate).toHaveBeenCalledWith({ ...filter, version: 1, status: 'draft', expiresAt: { $gt: now } },
      { $set: { status: 'verified', updatedAt: now, verifiedAt: now }, $inc: { version: 1 }, $push: { history: { action: 'verify', actor: 'user_real', at: now, reason: 'Evidence reviewed' } } }, { returnDocument: 'after' });
    expect(col.findOne).toHaveBeenCalledWith(filter, { projection: { _id: 1 } });
    expect(result.kind).toBe('not-found');
  });
  it('permits closure of expired or draft records, not reopening resolved records', async () => {
    col.findOneAndUpdate.mockResolvedValue(null); col.findOne.mockResolvedValue({ _id: new ObjectId(id) });
    expect((await transitionHazard({ id, version: 2, action: 'resolve', reason: 'Record superseded' }, 'user_real', allowed, now)).kind).toBe('conflict');
    expect(col.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ version: 2, beachId: { $in: allowed }, status: { $in: ['draft','verified'] } }), expect.anything(), { returnDocument: 'after' });
  });
});

it.each(['incident','advisory'] as const)('isolates %s from hazard records', async kind => {
  const collection = vi.fn(() => ({ insertOne: vi.fn() }));
  getDb.mockResolvedValue({ collection });
  await createHazard(input,'test',allowed,now,kind);
  expect(collection).toHaveBeenCalledWith(kind+'_registry');
});
