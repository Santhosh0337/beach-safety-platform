import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { AccountRole } from './AccountRole';

const { auth, read } = vi.hoisted(() => ({auth: vi.fn(), read: vi.fn()}));
vi.mock('@clerk/react', () => ({useAuth: auth}));
vi.mock('../../tourist/useResource', () => ({useResource: read}));
beforeEach(() => {
  vi.resetAllMocks();
  auth.mockReturnValue({isSignedIn: true, userId: 'a', sessionId: 'one'});
});
it.each(['Tourist','Fisherman','Lifeguard','Authority'])('shows %s from the authenticated profile', label => {
  read.mockReturnValue({state: {kind:'ok', data:{userId:'a',role:label.toLowerCase()}}});
  expect(renderToStaticMarkup(<AccountRole />)).toContain('>'+label+'<');
  expect(read).toHaveBeenCalledWith('/api/me', true);
});
it('hides unverified, invalid or stale profiles', () => {
  for (const state of [{kind:'loading'}, {kind:'error'}, {kind:'ok',data:{userId:'a',role:'invalid'}},
    {kind:'ok',data:{userId:'b',role:'authority'}}]) {
    read.mockReturnValue({state});
    expect(renderToStaticMarkup(<AccountRole />)).toBe('');
  }
});
it('does not fetch after sign-out', () => {
  auth.mockReturnValue({isSignedIn:false});
  expect(renderToStaticMarkup(<AccountRole />)).toBe('');
  expect(read).not.toHaveBeenCalled();
});
