import { getDb } from '../db/mongodb.js';
import { resolveUserAccess, type UserAccess, type UserRole } from '../../shared/access.js';
export { USER_ROLES, type UserRole } from '../../shared/access.js';

type UserRoleDocument = {
  clerkUserId: string;
  role: UserRole;
  displayName?: string;
  authorityScope?: unknown;
  updatedAt: Date;
  updatedBy?: string;
  changes?: { actor: string; at: Date; role: UserRole; scope: unknown }[];
};

let uniqueIndex: Promise<string> | undefined;

export async function getRoleCollection() {
  const db = await getDb();
  const collection = db.collection<UserRoleDocument>('user_roles');
  // Refuse to use ambiguous role rows. Never silently choose one of duplicate assignments.
  uniqueIndex ??= collection.createIndex({ clerkUserId: 1 }, { unique: true }).catch((error) => {
    uniqueIndex = undefined;
    throw error;
  });
  await uniqueIndex;
  return collection;
}

export async function getUserAccess(clerkUserId: string): Promise<UserAccess> {
  const collection = await getRoleCollection();
  // A single atomic upsert/read avoids accidentally returning a stale default role.
  const record = await collection.findOneAndUpdate(
    { clerkUserId },
    { $setOnInsert: { clerkUserId, role: 'tourist', updatedAt: new Date() } },
    { upsert: true, returnDocument: 'after' },
  );
  if (!record) throw new Error('User role could not be read');
  return resolveUserAccess(record.role, record.authorityScope);
}
