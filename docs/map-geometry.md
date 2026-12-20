# Beach map: zone geometry, accuracy and tile providers

This page explains what the zone map draws, where each outline comes from, how far it can be trusted,
and what to check before showing it to the public.

## What the map shows

| Mode | What is drawn | Source |
|---|---|---|
| Demonstration mode ON | Four **SIMULATED** sections, A to D, along a valid coastal partition (or no overlay if it fails) | `buildSimulatedZones` |
| Demonstration mode OFF | Verified or authority zone records (none exist yet) and **one beach-wide** band from the real marine forecast when suitable mapped geometry is available | `buildLiveIndicatorZone` |

Both dashboards use the same map component and the same model (`shared/geo/mapModel.ts`), so they cannot
disagree. The two modes never mix: live mode contains no simulated zone, and demonstration mode hides the
live indicator.

**Live mode is beach-wide on purpose.** The marine forecast has one value set for the surrounding sea area
and no detail within a beach, so the beach is not split into coloured sections. Dividing it would suggest
zone-level evidence that does not exist. When the system is given spatially resolved evidence (verified
hazard records with their own geometry, or authority-entered zones) those records are drawn as their own
zones through the existing `VERIFIED_ZONES` path.

## Where the outlines come from

Each beach has one **shoreline**, an ordered line with the sea on its right-hand side. Zones are cut from that
line and offset nominally 40 m landward and 110 m seaward (`BAND` in `shared/geo/shoreline.ts`).
The display width is not a measurement of a swimming area.

| Source | Used when | Accuracy label |
|---|---|---|
| `approximate-bearing` | Only when no mapped record exists; demonstration only. A 1 km straight line through the beach reference point, perpendicular to a hand-estimated seaward bearing in `shared/geo/coast.ts`. | `illustrative` |
| `osm-coastline` | After retrieval with `npx tsx scripts/fetch-shorelines.ts`; visual review is still required. A window of the OpenStreetMap `natural=coastline` nearest the reference point. | `derived-from-osm` |

**Neither is a survey, and neither is an authority-approved boundary.** The map says so on every view
("Illustrative outlines, not surveyed"), in the legend and in each zone's details.

Why the illustrative line can be wrong: the reference point in the beach registry is only as good as its
`locationAccuracy` (many are `approximate`, good to roughly a kilometre), and the seaward bearing is
estimated by hand. So the strips can sit away from the real waterline or be turned slightly. This is the
reason the generator script exists.

### Getting defensible shorelines

```
npx tsx scripts/fetch-shorelines.ts --dry          # shows the requests, no network
npx tsx scripts/fetch-shorelines.ts --missing --dry # preview only missing beaches
npx tsx scripts/fetch-shorelines.ts --missing      # only missing beaches
npx tsx scripts/fetch-shorelines.ts                # refresh all beaches
npx tsx scripts/fetch-shorelines.ts puri baga      # chosen beaches (others are kept)
```

Run only one retrieval process at a time. Existing entries are loaded even for a full refresh; an unreadable
or malformed generated file stops the run. A rejected or failed candidate never deletes existing data.
Each successful candidate is saved by a same-directory temporary file and rename, with the full registry's
missing IDs recalculated. A successful refresh replaces the previous candidate; review the Git diff.
The script uses a 45-second request timeout, up to four attempts, exponential backoff (2, 4, 8 seconds),
and honors Retry-After. A cooldown over two minutes or exhausted retries stops the batch with a nonzero
exit code. Resume with --missing; already saved entries are skipped. No new candidate is visually verified
by this process. Review the generated data against imagery before operational use.

It queries the public Overpass API (`OVERPASS_URL` can point elsewhere), pauses between requests, rejects a
beach with no coastline within 1.5 km, and writes `shared/geo/shorelines.generated.ts`. Then:

1. Open both dashboards, switch on demonstration mode and check each beach on the satellite basemap.
2. Investigate and correct any unsuitable beach segment. Do not replace a mapped curve with a straight line simply to make four sections appear.
3. Keep the attribution. OpenStreetMap data is © OpenStreetMap contributors under the ODbL; check whether its
   share-alike terms affect how you publish the generated file.

For official boundaries, trace them on the satellite view or take them from an authority survey and add
them as verified zone records. That is the only route to a boundary the UI can call authority-confirmed.

## Phase 10D: coastal partition construction

- Validate the stored beach ID, finite coordinates, source/accuracy pair and a 1.5 km display locality guard. This guard is not proof of beach identity. A corrupt stored mapped record is rejected, not replaced with a guessed line.
- Keep an existing full-width partition when its complete topology is valid. Otherwise compute offsets in a local metric plane with bounded miter joins, or try validated bisector offsets. Cuts are measured along the shoreline; adjacent sections share the same boundary.
- Try nominal width first, then 75%, 50%, 25% and 12.5%. Simplification is bounded to 0, 1, 3, 8 or 15 m; the stored coastline is never modified. All widths and simplification tolerances are display choices, not surveyed safety boundaries.
- Reject incomplete or self-intersecting partitions, intersecting internal cuts, and rings outside the locality guard. Live mode uses one outer boundary of a valid partition and never uses an approximate-bearing line.
- Fit bounds include the rendered rings; a missing overlay is reported separately from missing marine evidence. A label whose centroid is outside a concave ring is moved to an interior point.
- The 5 December 2026 dataset still needs manual geographic validation. Om Beach's intricate coastline cannot be safely partitioned by the bounded algorithm; show no overlay until its actual beach segment is reviewed. Suryalanka, Tarkarli and Chandrabhaga have no mapped record yet. Their existing illustrative demonstration geometry is not suitable for live colouring.
- Unit tests use explicit fixture lookups for synthetic shoreline assumptions. Integration tests cover the retrieved dataset and named benchmark beaches. Neither mathematical validity nor passing tests establishes geographic or operational safety validity.

## Basemaps and licensing

| Basemap | Default | Key needed | Notes |
|---|---|---|---|
| Satellite: Esri World Imagery | yes | no | Requires attribution (shown on the map). Esri's terms govern heavy or commercial use; check them, and consider an Esri account or API key, before a public launch. |
| Street: OpenStreetMap tiles | fallback and "MAP" button | no | The OSM tile usage policy forbids heavy use. A production site should use its own or a commercial tile service. |

Behaviour:
- The map fits the selected beach (never closer than zoom 17) and uses fractional zoom so the beach fills the view.
- Esri satellite tiles stop at zoom 17 (`maxNativeZoom`); closer views stretch the last real tile.
- After four consecutive failed satellite tiles the map switches to the street map and says so. If the street map also
  fails, it shows "Map unavailable". A single failed tile does not trigger anything.

To use another imagery provider, set `VITE_SATELLITE_TILE_URL` (an `https` template with `{z}`, `{x}`, `{y}`) and
`VITE_SATELLITE_ATTRIBUTION` in the frontend environment. A key inside that URL is visible in the browser, so use
one restricted to your domain. Invalid templates are ignored and the default is used.

## What this does not do

- It does not detect rip currents or measure conditions at a spot.
- It does not give zone-level live risk, because no zone-level data exists.
- It does not make the simulated demonstration real: simulated zones carry a dashed outline, a SIM tag and a
  SIMULATED notice, and show sample values that the demo colours are not calculated from.

## Phase 10E.1: bounded endpoint failover and local response cache

The CLI uses the main FOSSGIS endpoint and, by default, the Private.coffee endpoint
(https://overpass.private.coffee/api/interpreter). Check the operators' current usage policies:
https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances and
https://overpass.private.coffee/. These public services are not guaranteed to be available.
Set `OVERPASS_URL` for the primary and `OVERPASS_FALLBACK_URLS` for a comma-separated
list of alternatives (empty disables failover). At most three unique HTTPS endpoints are allowed.
The CLI makes two attempts per endpoint, sequentially, with a ten-second pause before switching.
Permanent errors, exhausted rate limits and long Retry-After values stop the batch instead of switching.
Do not use endpoint rotation to bypass provider limits.

Successful complete JSON responses (including rejected geometry candidates) are saved in the ignored
`.shoreline-cache/` directory, keyed by the exact query hash with endpoint and retrieval timestamp.
Normal runs use cache entries up to 24 hours old. `--refresh-cache` bypasses the cache.
`--diagnose --offline <beach-id>` uses the exact cached response regardless of age, never makes a
network request and never writes generated geometry. A cache miss is reported explicitly.
Diagnostic online runs may write the local cache but never the generated shoreline file.
Cached retrieval timestamps are preserved when writing generated geometry. Cache data remains ODbL data.
The cache is not a geographic verification or a forecast cache. No existing generated records are changed
by installing this patch. Use one CLI process at a time.

### Offline coastline import (Phase 10E.3)

Use the OSM-derived WGS84 coastline lines dataset from
https://osmdata.openstreetmap.de/data/coastlines.html (ODbL). The provider
processes and sometimes repairs OSM ways; the output is not a beach survey.
Download and extract the WGS84 ZIP, not the Mercator version. Python 3 and
PyShp are optional tooling only (`py -m pip install pyshp`), not application dependencies.

Example for the four unresolved beaches (boxes are search windows, not beach boundaries):

```powershell
py scripts/extract-coastlines.py "C:\path\to\lines.shp" "$HOME\Downloads\coastline-extract.json" --confirm-osm-wgs84 --bbox 80.48 15.85 80.57 15.94 --bbox 73.42 15.96 73.51 16.06 --bbox 86.05 19.79 86.15 19.88 --bbox 74.27 14.47 74.37 14.57
npx tsx scripts/import-shorelines.ts "$HOME\Downloads\coastline-extract.json" suryalanka
```

Use the actual extracted `.shp` filename. Preserve its companion files, including
`.prj`. The extractor retains original vertex order and full nearby line parts.
Local line IDs are not OSM way IDs. SHA-256 identifies the input shapefile;
import time is not the underlying observation date. The source declaration
requires the operator to confirm the input; it is not cryptographic proof of origin.

Preview never writes the registry. To apply a computationally valid proposal,
add `--apply` for that one beach. Existing records require the additional
`--replace` flag; do not replace Om Beach until its candidate has been reviewed.
Rejected proposals never write. The same distance and display/corridor checks
as the existing engine apply; a candidate may still fail. Never alter reference
or marine forecast coordinates simply to force a match. Back up the registry
before applying, and visually review the result before any deployment. Do not
run import and network retrieval concurrently. No live safety evidence is
created by this workflow.

### Phase 10E.5: map-only anchors

Suryalanka uses the approximate CPCB station 5686 location (NGT OA 693/2023);
Tarkarli and Chandrabhaga use the mapped beach feature references at
https://mapcarta.com/W622201700 and https://mapcarta.com/W277014051.
These are map anchors, not surveyed safety boundaries. The original registry
coordinates remain unchanged for marine forecasts and other existing consumers.
Om Beach offline previews try successively shorter windows on the mapped line,
without relaxing the minimum length, distance or partition checks. Review both
preview and imagery before explicitly importing. Preview attempts report the
requested half-window; the candidate list describes the default 1.2 km window.
