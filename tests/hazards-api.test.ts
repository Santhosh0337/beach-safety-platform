import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
const mocks = vi.hoisted(() => ({ authenticateClerkRequest: vi.fn(), getUserAccess: vi.fn(), listHazards: vi.fn(), createHazard: vi.fn(), transitionHazard: vi.fn() }));
vi.mock('../server/auth/clerk', () => ({ authenticateClerkRequest: mocks.authenticateClerkRequest }));
vi.mock('../server/auth/roles', () => ({ getUserAccess: mocks.getUserAccess }));
vi.mock('../server/hazards/registry', () => ({ listHazards: mocks.listHazards, createHazard: mocks.createHazard, transitionHazard: mocks.transitionHazard }));
import handler from '../api/hazards';

async function call(method: string, body?: unknown, url = '/api/hazards?beachId=marina-chennai') {
  const res = { code: 0, body: undefined as unknown, headers: {} as Record<string,string>,
    setHeader(key: string, value: string) { this.headers[key] = value; return this; },
    status(code: number) { this.code = code; return this; }, json(body: unknown) { this.body = body; return this; } };
  await handler({ method, body, url } as VercelRequest, res as unknown as VercelResponse);
  return res;
}
const draft = () => ({ beachId: 'marina-chennai', title: 'Test inspection', description: 'Test fixture for registry validation.', category: 'other',
  severity: 'high', evidenceSource: 'Test team', evidenceReference: 'TEST-01',
  observedAt: new Date(Date.now()-60_000).toISOString(), expiresAt: new Date(Date.now()+3600_000).toISOString() });
describe('private hazard API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.authenticateClerkRequest.mockResolvedValue({ status: 'signed-in', toAuth: () => ({ isAuthenticated: true, userId: 'user_real' }) });
    mocks.getUserAccess.mockResolvedValue({ role: 'authority', authorityScope: ['TN'] });
    mocks.listHazards.mockResolvedValue({ hazards: [], truncated: false, asOf: new Date().toISOString() });
  });
  it('denies unauthenticated and non-authority access', async () => {
    mocks.authenticateClerkRequest.mockResolvedValueOnce({ status: 'signed-out' });
    expect((await call('GET')).code).toBe(401);
    mocks.getUserAccess.mockResolvedValue({ role: 'tourist', authorityScope: 'national' });
    for (const method of ['GET','POST','PATCH']) expect((await call(method)).code).toBe(403);
    expect(mocks.listHazards).not.toHaveBeenCalled();
  });
  it('rejects missing beach or outside region before storage', async () => {
    expect((await call('GET', undefined, '/api/hazards')).code).toBe(400);
    expect((await call('GET', undefined, '/api/hazards?beachId=rushikonda')).code).toBe(403);
    expect((await call('POST', { ...draft(), beachId: 'rushikonda' })).code).toBe(403);
    expect(mocks.listHazards).not.toHaveBeenCalled();
    expect(mocks.createHazard).not.toHaveBeenCalled();
  });
  it('lists a selected authorized beach with no-store', async () => {
    const res = await call('GET');
    expect(res.code).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(mocks.listHazards).toHaveBeenCalledWith('marina-chennai', expect.arrayContaining(['marina-chennai']), expect.any(Date), 'hazard');
  });
  it('ignores forged status and actor on create', async () => {
    const input = draft();
    expect((await call('POST', { ...input, status: 'verified', actor: 'attacker' })).code).toBe(201);
    expect(mocks.createHazard).toHaveBeenCalledWith(input, 'user_real', expect.arrayContaining(['marina-chennai']), expect.any(Date), 'hazard');
  });
  it('uses only server scope and avoids leaking record existence', async () => {
    const input = { id: '507f1f77bcf86cd799439011', version: 1, action: 'verify', reason: 'Evidence reviewed' };
    mocks.transitionHazard.mockResolvedValueOnce({ kind: 'not-found' }).mockResolvedValueOnce({ kind: 'conflict' });
    expect((await call('PATCH', { ...input, allowed: ['rushikonda'] })).code).toBe(404);
    expect(mocks.transitionHazard).toHaveBeenCalledWith(input, 'user_real', expect.not.arrayContaining(['rushikonda']), expect.any(Date), 'hazard');
    expect((await call('PATCH', input)).code).toBe(409);
  });
  it.each(['incident', 'advisory'])('routes %s actions with the same regional controls', async kind => {
    const url = '/api/registries?kind=' + kind + '&beachId=marina-chennai';
    expect((await call('GET', undefined, url)).code).toBe(200);
    expect(mocks.listHazards.mock.calls[0][3]).toBe(kind);
    expect((await call('POST', draft(), url)).code).toBe(201);
    expect(mocks.createHazard.mock.calls[0][4]).toBe(kind);
    expect((await call('POST', {...draft(), beachId:'rushikonda'}, url)).code).toBe(403);
    mocks.transitionHazard.mockResolvedValue({kind:'not-found'});
    expect((await call('PATCH', {id:'507f1f77bcf86cd799439011', version:1, action:'resolve',reason:'Test closure reason'}, url)).code).toBe(404);
    expect(mocks.transitionHazard.mock.calls[0][4]).toBe(kind);
  });
  it.each(['user_roles','constructor','incident&kind=hazard',''])('rejects invalid registry %s', async kind => {
    expect((await call('POST',draft(),'/api/registries?kind='+kind)).code).toBe(400);
    expect(mocks.createHazard).not.toHaveBeenCalled();
  });
  it('does not expose DB error details', async () => {
    mocks.listHazards.mockRejectedValue(new Error('secret database URL'));
    const res = await call('GET');
    expect(res.code).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
