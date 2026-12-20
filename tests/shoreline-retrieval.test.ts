import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpoint, fetchWays, loadEntries, missingIds, retrieveWays, parseEndpoints } from '../scripts/shoreline-retrieval';
import { GENERATED_SHORELINES } from '../shared/geo/shorelines.generated';

const ok = () => new Response(JSON.stringify({ elements: [] }));
const noWait = async () => {};

describe('shoreline retrieval resilience', () => {
  it('retries temporary failures with exponential backoff', async () => {
    const delays: number[] = [];
    let calls = 0;
    await expect(fetchWays('https://example.invalid', 'query', {
      request: async () => ++calls < 3 ? new Response(null, { status: 504 }) : ok(),
      pause: async (ms) => { delays.push(ms); },
    })).resolves.toEqual([]);
    expect(delays).toEqual([2000, 4000]);
  });
  it('honors Retry-After and rejects partial responses', async () => {
    let calls = 0;
    const delays: number[] = [];
    await fetchWays('https://example.invalid', 'query', {
      request: async () => ++calls === 1 ? new Response(null, { status: 429, headers: { 'Retry-After': '10' } }) :
        calls === 2 ? new Response(JSON.stringify({ elements: [], remark: 'timeout' })) : ok(),
      pause: async (ms) => { delays.push(ms); },
    });
    expect(delays).toEqual([10000, 4000]);
  });
  it('does not retry permanent HTTP errors', async () => {
    let calls = 0;
    await expect(fetchWays('https://example.invalid', 'query', {
      request: async () => { calls++; return new Response(null, { status: 400 }); }, pause: noWait,
    })).rejects.toThrow('HTTP 400');
    expect(calls).toBe(1);
  });
  it('bounds retries', async () => {
    let calls = 0;
    await expect(fetchWays('https://example.invalid', 'query', {
      request: async () => { calls++; throw new Error('network'); }, pause: noWait,
    })).rejects.toThrow('network');
    expect(calls).toBe(4);
  });
  it('stops for a long provider cooldown', async () => {
    await expect(fetchWays('https://example.invalid', 'query', {
      request: async () => new Response(null, { status: 429, headers: { 'Retry-After': '300' } }),
      pause: async () => { throw new Error('must not retry'); },
    })).rejects.toThrow('long cooldown');
  });
  it('preserves existing records and writes full missing list at checkpoint', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'shoreline-test-'));
    try {
      const path = join(dir, 'generated.ts');
      const entries = { ...GENERATED_SHORELINES };
      const ids = [...Object.keys(entries), 'missing-example'];
      expect(await loadEntries(path)).toEqual({});
      await checkpoint(path, entries, ids, '2026-12-02T00:00:00Z');
      expect(await loadEntries(path)).toEqual(entries);
      expect(missingIds(ids, entries)).toEqual(['missing-example']);
      expect(await readFile(path, 'utf8')).toContain('missing-example');
      await writeFile(path, 'corrupt');
      await expect(loadEntries(path)).rejects.toThrow();
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});

describe('multi-endpoint retrieval and cache', () => {
  it('fails over sequentially and reuses the exact cached response offline', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'shoreline-cache-'));
    try {
      const endpoints = ['https://primary.invalid/', 'https://secondary.invalid/'];
      const calls: string[] = [];
      const delays: number[] = [];
      const options = { cacheDir: dir, request: (async (url: Parameters<typeof fetch>[0]) => {
        calls.push(String(url));
        return String(url) === endpoints[0] ? new Response(null, { status: 502 }) : ok();
      }) as typeof fetch, pause: async (ms: number) => { delays.push(ms); } };
      const result = await retrieveWays(endpoints, 'query', options);
      expect(calls).toEqual([endpoints[0], endpoints[0], endpoints[1]]);
      expect(delays).toEqual([2000, 10000]);
      expect(await retrieveWays(endpoints, 'query', { ...options, offline: true })).toEqual(result);
      await expect(retrieveWays(endpoints, 'other-query', { ...options, offline: true })).rejects.toThrow('No usable cached');
      expect(calls).toHaveLength(3);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('never switches providers to evade a rate limit or permanent HTTP error', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'shoreline-cache-'));
    try {
      for (const status of [429, 400]) {
        const calls: string[] = [];
        await expect(retrieveWays(['https://primary.invalid/', 'https://secondary.invalid/'], 'query', {
          cacheDir: dir, request: async (url: Parameters<typeof fetch>[0]) => { calls.push(String(url)); return new Response(null, { status }); }, pause: noWait,
        })).rejects.toThrow(`HTTP ${status}`);
        expect(calls).toEqual(Array(status === 429 ? 2 : 1).fill('https://primary.invalid/'));
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('validates and deduplicates endpoint configuration', () => {
    expect(parseEndpoints('https://primary.invalid', 'https://primary.invalid/, https://secondary.invalid')).toEqual(['https://primary.invalid/', 'https://secondary.invalid/']);
    expect(() => parseEndpoints('http://primary.invalid')).toThrow('HTTPS');
    expect(() => parseEndpoints('https://user:secret@primary.invalid')).toThrow('credentials');
  });
  it('refresh bypasses the cache without changing offline mode semantics', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'shoreline-cache-'));
    try {
      let calls = 0;
      const options = { cacheDir: dir, request: async () => { calls++; return ok(); }, pause: noWait };
      const endpoints = ['https://primary.invalid/'];
      await retrieveWays(endpoints, 'query', options);
      await retrieveWays(endpoints, 'query', options);
      await retrieveWays(endpoints, 'query', { ...options, refresh: true });
      expect(calls).toBe(2);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
