import {allowWrite} from '../../server/policy.js';

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateClerkRequest } from '../../server/auth/clerk.js';
import { getRoleCollection } from '../../server/auth/roles.js';
import { isUserRole, parseAuthorityScope } from '../../shared/access.js';
function getAdminUserIds(): string[] {
  return (process.env.ADMIN_CLERK_USER_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const state = await authenticateClerkRequest(req);

    if (state.status !== 'signed-in') {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const auth = state.toAuth();

    if (!auth.isAuthenticated || !auth.userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    if (!getAdminUserIds().includes(auth.userId)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    if(!allowWrite(req,res,auth.userId,'admin')) return;
    const body = req.body as {
      clerkUserId?: unknown;
      role?: unknown;
      authorityScope?: unknown;
    };

    if (
      !body || Object.keys(body).some(k=>!['clerkUserId','role','authorityScope'].includes(k)) ||
      typeof body?.clerkUserId !== 'string' ||
      body.clerkUserId.length>128 ||
      !/^user_[a-zA-Z0-9_-]+$/.test(body.clerkUserId) ||
      !isUserRole(body.role)
    ) {
      res.status(400).json({ error: 'Invalid user ID or role' });
      return;
    }

    const authorityScope = parseAuthorityScope(body.authorityScope);
    if (body.role === 'authority' ? authorityScope === null : body.authorityScope != null) {
      res.status(400).json({ error: 'Authority requires an explicit national or regional scope; other roles cannot have a scope' });
      return;
    }

    const collection = await getRoleCollection();

    await collection.updateOne(
      { clerkUserId: body.clerkUserId },
      {
        $push: { changes: { $each: [{ actor:auth.userId, at:new Date(), role:body.role, scope:authorityScope }], $slice:-100 } },
        $set: {
          role: body.role,
          authorityScope,
          updatedAt: new Date(),
          updatedBy: auth.userId,
        },
      },
      { upsert: true },
    );

    res.status(200).json({
      success: true,
      clerkUserId: body.clerkUserId,
      role: body.role,
      authorityScope,
    });
  } catch (error) {
    console.error('Admin role assignment failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ error: 'Unable to assign role' });
  }
}
