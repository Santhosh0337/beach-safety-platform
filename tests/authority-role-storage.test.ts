import { describe, expect, it, vi } from 'vitest';
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('../server/db/mongodb', () => ({ getDb }));
import { getUserAccess } from '../server/auth/roles';

describe('role storage', () => {
  it('fails closed if role uniqueness cannot be ensured, and retries after remediation', async () => {
    const collection = {
      createIndex: vi.fn().mockRejectedValueOnce(new Error('duplicate role records')).mockResolvedValue('clerkUserId_1'),
      findOneAndUpdate: vi.fn().mockResolvedValue({ role: 'authority', authorityScope: ['TN'] }),
    };
    getDb.mockResolvedValue({ collection: () => collection });
    await expect(getUserAccess('user_example')).rejects.toThrow();
    expect(collection.findOneAndUpdate).not.toHaveBeenCalled();
    expect(await getUserAccess('user_example')).toEqual({ role: 'authority', authorityScope: ['TN'] });
    expect(collection.createIndex).toHaveBeenLastCalledWith({ clerkUserId: 1 }, { unique: true });
    expect(collection.findOneAndUpdate).toHaveBeenCalledWith(
      { clerkUserId: 'user_example' },
      { $setOnInsert: { clerkUserId: 'user_example', role: 'tourist', updatedAt: expect.any(Date) } },
      { upsert: true, returnDocument: 'after' },
    );
  });
});
