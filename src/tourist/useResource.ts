import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { API_BASE_URL } from '../lib/apiBase';
import type { ApiErrorBody } from './types';

export type ResourceState<T> =
  | { kind: 'loading' }
  | { kind: 'ok'; data: T }
  | { kind: 'error'; message: string; body?: ApiErrorBody };

export function useResource<T>(path: string, authenticated: boolean) {
  const [state, setState] = useState<ResourceState<T>>({ kind: 'loading' });
  const [version, setVersion] = useState(0);
  const { isLoaded, isSignedIn, getToken } = useAuth();

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const inbox = path === '/api/notifications' || path === '/api/field?inbox=1';
    const desk = path.startsWith('/api/field?beachId=') && !path.includes('roster');
    if (!desk && !inbox && !path.startsWith('/api/risk?')) return;
    const eventName = desk ? 'alai-desk' : inbox ? 'alai-inbox' : 'alai-risk';
    const update = () => setVersion(value => value + 1);
    window.addEventListener(eventName, update);
    const tick = () => { if (!document.hidden) update(); };
    const timer = window.setInterval(tick, inbox || desk ? 30_000 : 5 * 60_000);
    if(inbox || desk) document.addEventListener('visibilitychange',tick);
    return () => {
      window.removeEventListener(eventName, update);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',tick);
    };
  }, [path]);

  useEffect(() => {
    if (authenticated && !isLoaded) return;

    let active = true;
    const controller = new AbortController();

    async function load() {
      // Field panels are keyed by session and beach. Keep forms mounted during polling.
      const polling=path==='/api/notifications' || (path.startsWith('/api/field?') && !path.includes('roster'));
      setState(old=>polling && old.kind==='ok' ? old : {kind:'loading'});

      try {
        const headers: Record<string, string> = {};

        if (authenticated) {
          if (!isSignedIn) {
            throw new Error('Sign in is required to load this resource.');
          }

          const token = await getToken();
          if (!token) {
            throw new Error('Could not obtain an authentication token.');
          }

          headers.Authorization = `Bearer ${token}`;
        }

        const url = API_BASE_URL ? `${API_BASE_URL}${path}` : path;
        const response = await fetch(url, {
          method: 'GET',
          headers,
          signal: AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]),
        });

        let body: unknown;
        try {
          body = await response.json();
        } catch {
          throw new Error(`The API returned an invalid response (${response.status}).`);
        }

        if (!response.ok) {
          const errorBody =
            body && typeof body === 'object'
              ? (body as ApiErrorBody)
              : undefined;

          throw Object.assign(
            new Error(
              response.status===401 ? 'Sign in again to continue.' :
              errorBody?.message ??
                errorBody?.error ??
                `Request failed (${response.status})`,
            ),
            { body: errorBody },
          );
        }

        if (active) setState({ kind: 'ok', data: body as T });
      } catch (error) {
        if (!active || (error instanceof Error && error.name === 'AbortError')) {
          return;
        }

        const body = (error as Error & { body?: ApiErrorBody }).body;
        setState({
          kind: 'error',
          message: error instanceof Error && error.name==='TimeoutError' ? 'The request timed out. Refresh to retry.' :
            error instanceof TypeError ? 'Connection failed. Check your network and retry.' :
            error instanceof Error ? error.message : 'Request failed',
          ...(body ? { body } : {}),
        });
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [path, authenticated, version, isLoaded, isSignedIn, getToken]);

  return { state, reload };
}
