/**
 * Fetches OpenStreetMap coastline geometry for each registered beach and writes
 * shared/geo/shorelines.generated.ts. NEEDS NETWORK ACCESS. It does not touch MongoDB.
 *
 *   npx tsx scripts/fetch-shorelines.ts                 # every registered beach
 *   npx tsx scripts/fetch-shorelines.ts puri baga       # chosen beach ids (others are kept)
 *   npx tsx scripts/fetch-shorelines.ts --missing       # only beaches without stored geometry
 *   npx tsx scripts/fetch-shorelines.ts --diagnose om-beach # query and inspect candidates, no writes
 *   npx tsx scripts/fetch-shorelines.ts --dry           # print what would be requested, no network
 *
 * Optional: OVERPASS_URL (default https://overpass-api.de/api/interpreter). Requests are made one at
 * a time with a pause between them, as the public Overpass service asks.
 *
 * Review the result before using it: open the map, check that the zones sit on the real shore, and
 * keep the OpenStreetMap attribution. A beach with no coastline mapped near its reference point is
 * left out and keeps the illustrative line. Nothing here is a survey.
 */
import { fileURLToPath } from 'node:url';
import { BEACHES } from '../shared/geo/beaches';
import { getMapAnchor } from '../shared/geo/mapAnchors';
import {
  overpassQuery,
  diagnoseShorelineCandidates,
  toBeachShoreline,
} from '../shared/geo/osmShoreline';
import { checkpoint, retrieveWays, parseEndpoints, loadEntries, missingIds, sleep } from './shoreline-retrieval';

const OUT = fileURLToPath(new URL('../shared/geo/shorelines.generated.ts', import.meta.url));
const ENDPOINT = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
const CACHE = fileURLToPath(new URL('../.shoreline-cache/', import.meta.url));
const PAUSE_MS = 2000;

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const diagnose = args.includes('--diagnose');
  const offline = args.includes('--offline');
  const refresh = args.includes('--refresh-cache');
  if (offline && (!diagnose || refresh)) throw new Error('--offline requires --diagnose and cannot refresh cache');
  const endpoints = parseEndpoints(ENDPOINT, process.env.OVERPASS_FALLBACK_URLS ?? 'https://overpass.private.coffee/api/interpreter');
  const onlyMissing = args.includes('--missing');
  const chosen = args.filter((a) => !a.startsWith('--'));
  const ids = BEACHES.map((b) => b.id);
  const known = new Set(ids);
  const invalid = args.filter((a) => a.startsWith('--') ? !['--dry', '--missing', '--diagnose', '--offline', '--refresh-cache'].includes(a) : !known.has(a));
  if (invalid.length) throw new Error(`Unknown argument(s): ${invalid.join(', ')}`);
  const entries = await loadEntries(OUT);
  const beaches = BEACHES.filter((b) => (!chosen.length || chosen.includes(b.id)) && (!onlyMissing || !Object.hasOwn(entries, b.id)));
  const counts = { retrieved: 0, refreshed: 0, retained: 0, rejected: 0, failed: 0 };
  console.log(`Selected ${beaches.length} beach(es); ${Object.keys(entries).length} existing entries.`);
  for (const [index, beach] of beaches.entries()) {
    const anchor = getMapAnchor(beach.id)!;
    const query = overpassQuery(anchor.lat, anchor.lng);
    if (dry) { console.log(`${beach.id}: ${query}`); continue; }
    const had = Object.hasOwn(entries, beach.id);
    let picked;
    let fetchedAt: string;
    try {
      const resultData = await retrieveWays(endpoints, query, {
        cacheDir: CACHE, offline, refresh,
        onEvent: (message) => console.log(`${beach.id}: ${message}`),
        onRetry: (message, delay) => console.log(`${beach.id}: ${message}; retry in ${delay} ms`),
      });
      const { ways } = resultData;
      fetchedAt = resultData.fetchedAt;
      const result = diagnoseShorelineCandidates(ways, anchor.lat, anchor.lng);
      picked = result.picked;
      if (diagnose || !picked) console.log(`${beach.id}: ${ways.length} ways; candidates ${JSON.stringify(result.candidates.slice(0, 10))}`);
    } catch (error) {
      counts.failed += 1;
      if (had) counts.retained += 1;
      console.warn(`${beach.id}: failed (${String(error)}); ${had ? 'existing geometry retained' : 'illustrative fallback'}`);
      // Stop after exhausted retries to avoid hammering an unhealthy public endpoint.
      process.exitCode = 1;
      break;
    }
    if (picked) {
      const now = new Date().toISOString();
      if (diagnose) {
        console.log(`${beach.id}: candidate found; diagnostic mode, no write`);
      } else {
        entries[beach.id] = toBeachShoreline(beach.id, picked, fetchedAt);
        // Write errors are fatal, not network failures. Previous checkpoint remains intact.
        await checkpoint(OUT, entries, ids, now);
        counts[had ? 'refreshed' : 'retrieved'] += 1;
        console.log(`${beach.id}: OK, ${picked.points.length} points, nearest segment ${(picked.nearestKm * 1000).toFixed(0)} m; visual review required`);
      }
    } else {
      counts.rejected += 1;
      if (had) counts.retained += 1;
      console.log(`${beach.id}: no acceptable candidate; ${had ? 'existing geometry retained' : 'illustrative fallback'}`);
    }
    if (index < beaches.length - 1) await sleep(PAUSE_MS);
  }
  if (dry || diagnose) return;
  const missing = missingIds(ids, entries);
  console.log(JSON.stringify({ ...counts, totalMapped: ids.length - missing.length, missing }, null, 2));
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
