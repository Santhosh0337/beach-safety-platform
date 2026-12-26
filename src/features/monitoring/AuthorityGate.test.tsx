import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorityGate } from './AuthorityGate';

const { useAuth, useResource } = vi.hoisted(() => ({ useAuth: vi.fn(), useResource: vi.fn() }));
vi.mock('@clerk/react', () => ({
  useAuth,
  SignInButton: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../tourist/useResource', () => ({ useResource }));
vi.mock('../../components/layout/TopBar', () => ({
  TopBar: () => <header>Alai</header>,
}));
vi.mock('./MonitoringPage', () => ({
  MonitoringPage: () => <div>Private monitoring content</div>,
}));

function render() {
  return renderToStaticMarkup(<AuthorityGate health={{ kind: 'loading' }} />);
}

describe('authority gateway presentation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, userId: 'user_test', sessionId: 'session_test' });
  });
  it('hides the rail and private content before signing in', () => {
    useAuth.mockReturnValue({ isLoaded: true, isSignedIn: false });
    const html = render();
    expect(html).toContain('Sign in to authority monitoring');
    expect(html).not.toContain('Dashboard sections');
    expect(html).not.toContain('Private monitoring content');
    expect(useResource).not.toHaveBeenCalled();
  });
  it('hides the rail for a pending or mismatched profile', () => {
    for (const state of [
      { kind: 'loading' },
      { kind: 'error' },
      { kind: 'ok', data: { userId: 'user_other', role: 'authority', authorityScope: 'national' } },
    ]) {
      useResource.mockReturnValue({ state, reload: vi.fn() });
      const html = render();
      expect(html).not.toContain('Dashboard sections');
      expect(html).not.toContain('Private monitoring content');
    }
  });
  it('hides the rail for tourists and unassigned authorities', () => {
    for (const role of ['tourist', 'authority']) {
      useResource.mockReturnValue({ state: { kind: 'ok', data: { userId: 'user_test', role, authorityScope: null } }, reload: vi.fn() });
      const html = render();
      expect(html).toContain('Authority access required');
      expect(html).not.toContain('Dashboard sections');
      expect(html).not.toContain('Private monitoring content');
    }
  });
  it('shows the dashboard and only the verified scope for authorized users', () => {
    for (const [authorityScope, scopeLabel] of [['national', 'National'], [['TN'], 'Tamil Nadu']] as const) {
      useResource.mockReturnValue({ state: { kind: 'ok', data: { userId: 'user_test', role: 'authority', authorityScope } }, reload: vi.fn() });
      const html = render();
      expect(html).toContain('Dashboard sections');
      expect(html).toContain('Private monitoring content');
      expect(html).toContain(scopeLabel);
      expect(html).toContain('Check access again');
    }
  });
});
