import { readFile, rename, writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { readGeneratedShorelines, renderGeneratedShorelines, type OverpassWay } from '../shared/geo/osmShoreline';
import type { BeachShoreline } from '../shared/geo/shoreline';

type Entries = Record<string, BeachShoreline>;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Only a genuinely absent file is an empty starting point. Never overwrite unreadable data.
export async function loadEntries(path: string): Promise<Entries> {
  let source: string;
  try { source = await readFile(path, 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
  return readGeneratedShorelines(source);
}

export function missingIds(ids: readonly string[], entries: Entries): string[] {
  return ids.filter((id) => !Object.hasOwn(entries, id));
}

export async function checkpoint(path: string, entries: Entries, ids: readonly string[], now: string) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, renderGeneratedShorelines(entries, missingIds(ids, entries), now), { encoding: 'utf8', flag: 'wx' });
    await rename(tmp, path);
  } finally { await rm(tmp, { force: true }); }
}

class RequestFailure extends Error {
  readonly retryable: boolean;
  readonly delayMs: number;
  constructor(message: string, retryable: boolean, delayMs = 0) {
    super(message);
    this.retryable = retryable;
    this.delayMs = delayMs;
  }
}

function retryDelay(value: string | null): number {
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

type FetchOptions = {
  request?: typeof fetch; pause?: typeof sleep; attempts?: number; timeoutMs?: number;
  onRetry?: (message: string, delay: number) => void;
  onResponse?: (json: OverpassResponse) => void;
};
type OverpassResponse = { elements: OverpassWay[]; remark?: string };

function validResponse(value: unknown): value is OverpassResponse {
  if (!value || typeof value !== 'object') return false;
  const json = value as OverpassResponse;
  return Array.isArray(json.elements) && !json.remark && json.elements.every((way) => way && typeof way === 'object' && !Array.isArray(way));
}

export async function fetchWays(endpoint: string, query: string, options: FetchOptions = {}): Promise<OverpassWay[]> {
  const request = options.request ?? fetch;
  const pause = options.pause ?? sleep;
  const attempts = options.attempts ?? 4;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await request(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'beach-safety-platform-shoreline-fetch/1.0' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(options.timeoutMs ?? 45000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new RequestFailure(`HTTP ${response.status}`, [408, 429, 500, 502, 503, 504].includes(response.status), retryDelay(response.headers.get('Retry-After')));
      }
      const json = await response.json() as { elements?: OverpassWay[]; remark?: string } | null;
      if (!validResponse(json)) {
        throw new RequestFailure('Invalid or incomplete Overpass response', true);
      }
      options.onResponse?.(json);
      return json.elements;
    } catch (error) {
      if (error instanceof RequestFailure && (!error.retryable || error.delayMs > 120000)) {
        if (error.delayMs > 120000) throw new RequestFailure(`Provider requested a long cooldown (${error.delayMs} ms); stop and retry later`, false);
        throw error;
      }
      if (attempt === attempts) {
        // A rate limit or explicit cooldown must not trigger endpoint hopping.
        if (error instanceof RequestFailure && (error.message === 'HTTP 429' || error.delayMs > 0)) {
          throw new RequestFailure(`${error.message}; provider cooldown, stop and retry later`, false);
        }
        throw error;
      }
      const delay = Math.max(2000 * 2 ** (attempt - 1), error instanceof RequestFailure ? error.delayMs : 0);
      // Honor long Retry-After values by stopping the batch instead of retrying prematurely.
      if (delay > 120000) throw new Error(`Provider requested a long cooldown (${delay} ms); stop and retry later`, { cause: error });
      options.onRetry?.(error instanceof Error ? error.message : String(error), delay);
      await pause(delay);
    }
  }
  throw new Error('No request attempts configured');
}

/** Sequential, bounded failover. Explicit endpoint lists are HTTPS-only and credential-free. */
export function parseEndpoints(primary: string, alternatives = ''): string[] {
  const urls = [primary, ...alternatives.split(',').map((s) => s.trim()).filter(Boolean)].map((value) => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('Overpass endpoints must be HTTPS URLs without credentials, query or fragment');
    }
    return url.href;
  });
  const unique = [...new Set(urls)];
  if (unique.length > 3) throw new Error('Configure at most three Overpass endpoints');
  return unique;
}

type CachedResponse = { query: string; endpoint: string; fetchedAt: string; response: OverpassResponse };
export async function retrieveWays(endpoints: readonly string[], query: string, options: FetchOptions & {
  cacheDir: string; offline?: boolean; refresh?: boolean;
  onEvent?: (message: string) => void;
}): Promise<{ ways: OverpassWay[]; fetchedAt: string }> {
  const path = join(options.cacheDir, `${createHash('sha256').update(query).digest('hex')}.json`);
  const report = options.onEvent ?? (() => {});
  if (!options.refresh) {
    try {
      const cached = JSON.parse(await readFile(path, 'utf8')) as CachedResponse;
      if (cached.query !== query || !validResponse(cached.response) || typeof cached.endpoint !== 'string' ||
          typeof cached.fetchedAt !== 'string' || !Number.isFinite(Date.parse(cached.fetchedAt))) throw new Error('Invalid cached response');
      const age = Date.now() - Date.parse(cached.fetchedAt);
      if (age >= 0 && (options.offline || age <= 24 * 60 * 60 * 1000)) {
        report(`cache hit (${cached.fetchedAt}, ${cached.endpoint})`);
        return { ways: cached.response.elements, fetchedAt: cached.fetchedAt };
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') report(`cache ignored: ${String(error)}`);
    }
  }
  if (options.offline) throw new Error('No usable cached response for this exact query; offline mode made no request');
  let last: unknown;
  for (const [index, endpoint] of endpoints.entries()) {
    let response: OverpassResponse | undefined;
    report(`requesting ${endpoint}`);
    try {
      await fetchWays(endpoint, query, { ...options, attempts: options.attempts ?? 2, onResponse: (json) => { response = json; } });
    } catch (error) {
      last = error;
      if (error instanceof RequestFailure && !error.retryable) throw error;
      if (index + 1 < endpoints.length) {
        report(`endpoint failed (${String(error)}); switching after 10 s`);
        await (options.pause ?? sleep)(10000);
      }
      continue;
    }
    if (!response) throw new Error('Missing successful response');
    const fetchedAt = new Date().toISOString();
    const record: CachedResponse = { query, endpoint, fetchedAt, response };
    // Cache failures are local I/O failures, not a reason to query another public server.
    await mkdir(options.cacheDir, { recursive: true });
    const tmp = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, JSON.stringify(record), { encoding: 'utf8', flag: 'wx' });
      await rename(tmp, path);
    } finally { await rm(tmp, { force: true }); }
    return { ways: record.response.elements, fetchedAt };
  }
  throw new Error('All configured Overpass endpoints failed', { cause: last });
}
