import {allowWrite} from '../server/policy.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateClerkRequest } from '../server/auth/clerk.js';
import { getUserAccess } from '../server/auth/roles.js';
import { authorizedBeachIds } from '../shared/access.js';
import { isRegisteredBeachId } from '../shared/geo/beaches.js';
import { validateHazardInput, validateHazardTransition } from '../shared/hazards.js';
import { listHazards, createHazard, transitionHazard } from '../server/hazards/registry.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST', 'PATCH'].includes(req.method ?? '')) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    res.status(405).json({ error: 'Method not allowed' }); return;
  }
  try {
    const state = await authenticateClerkRequest(req);
    if (state.status !== 'signed-in') { res.status(401).json({ error: 'Unauthorized' }); return; }
    const auth = state.toAuth();
    if (!auth.isAuthenticated || !auth.userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
    if(!allowWrite(req,res,auth.userId,'hazards')) return;
    const allowed = authorizedBeachIds(await getUserAccess(auth.userId));
    if (!allowed.length) { res.status(403).json({ error: 'Forbidden' }); return; }
    const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const kind = params.get('kind') ?? (req.url?.startsWith('/api/registries') ? null : 'hazard');
    if (params.getAll('kind').length > 1 || (kind !== 'hazard' && kind !== 'incident' && kind !== 'advisory')) {
      res.status(400).json({ error: 'Invalid registry' }); return;
    }
    const now = new Date();
    if (req.method === 'GET') {
      const beachId = params.get('beachId');
      if (!beachId || !isRegisteredBeachId(beachId)) { res.status(400).json({ error: 'Choose a registered beach' }); return; }
      if (!allowed.includes(beachId)) { res.status(403).json({ error: 'Forbidden' }); return; }
      res.status(200).json(await listHazards(beachId, allowed, now, kind)); return;
    }
    if (req.method === 'POST') {
      const input = validateHazardInput(req.body, now.getTime());
      if (!input.ok) { res.status(400).json({ error: input.message }); return; }
      if (!allowed.includes(input.value.beachId)) { res.status(403).json({ error: 'Forbidden' }); return; }
      res.status(201).json({ hazard: await createHazard(input.value, auth.userId, allowed, now, kind) }); return;
    }
    const input = validateHazardTransition(req.body);
    if (!input.ok) { res.status(400).json({ error: input.message }); return; }
    const result = await transitionHazard(input.value, auth.userId, allowed, now, kind);
    if (result.kind === 'ok') { res.status(200).json({ hazard: result.hazard }); return; }
    if (result.kind === 'not-found') { res.status(404).json({ error: 'Record not found' }); return; }
    res.status(409).json({ error: 'Record changed, expired or action is not allowed. Refresh before retrying.' });
  } catch (error) {
    console.error('Hazard registry failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ error: 'Registry unavailable' });
  }
}
