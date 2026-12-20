/** Read a local extract only. Preview by default; one explicit beach per invocation. */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BEACHES } from '../shared/geo/beaches';
import { checkpoint, loadEntries } from './shoreline-retrieval';
import { mergeOfflineProposal, parseOfflineExtract, proposeOfflineShoreline } from './offline-coastline';

async function main() {
  const [file, beachId, ...flags] = process.argv.slice(2);
  if (!file || !beachId || flags.some(f => f !== '--apply' && f !== '--replace') ||
      (flags.includes('--replace') && !flags.includes('--apply'))) {
    throw new Error('Usage: npx tsx scripts/import-shorelines.ts <extract.json> <beach-id> [--apply [--replace]]');
  }
  const out = fileURLToPath(new URL('../shared/geo/shorelines.generated.ts', import.meta.url));
  const entries = await loadEntries(out);
  // Fail closed rather than create a new registry if the existing baseline disappeared.
  if (!Object.keys(entries).length) throw new Error('Existing shoreline registry missing or empty; restore backup first');
  const extract = parseOfflineExtract(JSON.parse(await readFile(file, 'utf8')));
  const now = new Date().toISOString();
  const result = proposeOfflineShoreline(beachId, extract, now);
  console.log(JSON.stringify({ beachId, existing: Object.hasOwn(entries, beachId), reason: result.reason,
    attempts: result.attempts, candidates: result.candidates.slice(0, 10), proposal: result.record }, null, 2));
  if (!flags.includes('--apply')) { console.log('Preview only; registry unchanged.'); return; }
  const next = mergeOfflineProposal(entries, result.record, flags.includes('--replace'));
  if (next === entries) { console.log('No write: rejected candidate or existing record protected.'); process.exitCode = 1; return; }
  await checkpoint(out, next, BEACHES.map(b => b.id), now);
  console.log(`Saved ${beachId}; ${Object.keys(next).length} records. Visual review required before deployment.`);
}
void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
