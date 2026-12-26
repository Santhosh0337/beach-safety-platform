import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('../server/db/mongodb', () => ({ getDb }));
import { listHazardReports, updateHazardReportStatus } from '../server/tourist/records';

const id = new ObjectId('507f1f77bcf86cd799439011');
const allowedBeachIds = ['rushikonda'];
const filter = { _id: id, beachId: { $in: allowedBeachIds } };

describe('report database authorization filters', () => {
  const collection = {
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    getDb.mockResolvedValue({ collection: () => collection });
  });
  it('filters by scope before sorting and limiting', async () => {
    const cursor = { sort: vi.fn(), limit: vi.fn(), toArray: vi.fn().mockResolvedValue([]) };
    cursor.sort.mockReturnValue(cursor);
    cursor.limit.mockReturnValue(cursor);
    collection.find.mockReturnValue(cursor);
    await listHazardReports(allowedBeachIds);
    expect(collection.find).toHaveBeenCalledWith({ beachId: { $in: allowedBeachIds } });
    expect(cursor.limit).toHaveBeenCalledWith(200);
  });
  it('does not distinguish out-of-scope and missing IDs', async () => {
    collection.findOne.mockResolvedValue(null);
    expect(await updateHazardReportStatus({ id, status: 'under-review', changedBy: 'user_authority', allowedBeachIds }))
      .toEqual({ success: false, reason: 'not-found' });
    expect(collection.findOne).toHaveBeenCalledWith(filter, { projection: { status: 1 } });
    expect(collection.findOneAndUpdate).not.toHaveBeenCalled();
  });
  it('scopes mutation and concurrent-conflict lookup', async () => {
    collection.findOne.mockResolvedValueOnce({ status: 'submitted' }).mockResolvedValueOnce({ status: 'rejected' });
    collection.findOneAndUpdate.mockResolvedValue(null);
    expect(await updateHazardReportStatus({ id, status: 'under-review', changedBy: 'user_authority', allowedBeachIds }))
      .toEqual({ success: false, reason: 'invalid-transition', currentStatus: 'rejected' });
    expect(collection.findOneAndUpdate).toHaveBeenCalledWith(
      { ...filter, status: 'submitted' },
      expect.objectContaining({ $push: { statusHistory: expect.objectContaining({ changedBy: 'user_authority' }) } }),
      { returnDocument: 'after' },
    );
    expect(collection.findOne).toHaveBeenLastCalledWith(filter, { projection: { status: 1 } });
  });
});
