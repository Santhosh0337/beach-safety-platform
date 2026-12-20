/**
 * Marine coverage report. Calls the REAL Open-Meteo Marine API through the same adapter the server
 * uses, for a list of beaches, and prints a Markdown table. It does not touch MongoDB.
 *
 *   npx tsx scripts/marine-coverage-report.ts                 # the ten requested beaches
 *   npx tsx scripts/marine-coverage-report.ts --all           # every registered beach
 *   npx tsx scripts/marine-coverage-report.ts puri baga       # chosen beach ids
 *   npx tsx scripts/marine-coverage-report.ts --dry           # no network: only the request points
 *
 * A beach is reported as SUPPORTED only when the adapter returned a record whose grid point passed
 * validation AND at least one measurement is present. An HTTP 200 alone proves nothing.
 */
import { BEACHES } from '../shared/geo/beaches';
import { seawardBearing } from '../shared/geo/coast';
import { MarineCoverageError, fetchMarineConditions } from '../server/marine/openMeteo';
import { candidatePoints, gridProblem } from '../server/marine/seaCells';
import { getMarineBeach } from '../server/marine/beaches';

const REQUESTED = ['rushikonda', 'rk-beach', 'marina-chennai', 'varkala', 'baga', 'juhu', 'gokarna', 'puri', 'digha', 'mandvi'];

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const ids = args.includes('--all') ? BEACHES.map((b) => b.id) : args.filter((a) => !a.startsWith('--')).length > 0 ? args.filter((a) => !a.startsWith('--')) : REQUESTED;

const f = (n: number | null | undefined, d = 4) => (typeof n === 'number' ? n.toFixed(d) : '-');

async function main() {
  const rows: string[] = [];
  const header = dry
    ? '| Beach | Beach lat, lng | Seaward bearing | Request points (nearest-sea-cell, then probes) |\n|---|---|---|---|'
    : '| Beach | Beach lat, lng | Request point | Grid point | Grid km | Selection | Result | Values (Hs/Tp/dir/SST) | Model time (UTC) | Model age | Automatic grid check | Reason |\n|---|---|---|---|---|---|---|---|---|---|---|---|';

  for (const id of ids) {
    const beach = getMarineBeach(id);
    if (!beach) {
      rows.push(`| ${id} | not registered | | | | | UNSUPPORTED | | | | | not in the beach registry |`);
      continue;
    }
    const bearing = seawardBearing(id);
    if (dry) {
      const pts = candidatePoints(beach).map((p) => `${f(p.latitude)}, ${f(p.longitude)} (${p.selection === 'nearest-sea-cell' ? 'beach point' : `${p.offsetKm} km`})`);
      rows.push(`| ${id} | ${f(beach.latitude)}, ${f(beach.longitude)} | ${bearing ?? 'none'}° | ${pts.join('<br>')} |`);
      continue;
    }
    try {
      const r = await fetchMarineConditions(beach);
      const problem = gridProblem(beach, r.coordinates.latitude, r.coordinates.longitude);
      const ageMin = Math.round((Date.now() - Date.parse(`${r.observedAt}Z`)) / 60000);
      const status = ageMin > 180 ? 'STALE' : 'VALID';
      const values = [r.waveHeightM, r.wavePeriodSeconds, r.waveDirectionDegrees, r.seaSurfaceTemperatureC].map((v) => (v === null ? 'null' : String(v))).join(' / ');
      rows.push(
        `| ${id} | ${f(beach.latitude)}, ${f(beach.longitude)} | ${f(r.requestPoint?.latitude)}, ${f(r.requestPoint?.longitude)} | ${f(r.coordinates.latitude)}, ${f(r.coordinates.longitude)} | ${f(r.gridDistanceKm, 1)} | ${r.gridSelection} | ${status} | ${values} | ${r.observedAt} | ${ageMin} min | ${problem ?? 'pass'} | ${(r.qualityNotes ?? []).join('; ') || '-'} |`,
      );
    } catch (error) {
      const kind = error instanceof MarineCoverageError ? 'NO COVERAGE' : 'PROVIDER ERROR (transient)';
      rows.push(`| ${id} | ${f(beach.latitude)}, ${f(beach.longitude)} | | | | | ${kind} | | | | | ${(error as Error).message.replace(/\|/g, '/')} |`);
    }
  }

  console.log(`${header}\n${rows.join('\n')}`);
  if (!dry) {
    console.log(
      '\nThe automatic grid check tests distance (limit 40 km) and coast side. It cannot tell you that the grid point is a good\nrepresentation of surf-zone conditions at the beach; confirm that on a map and with a local authority before operational use.',
    );
  }
}

void main();
