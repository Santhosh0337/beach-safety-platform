# Phase 10 acceptance: Alai coastal maps

## Scope and automated acceptance

The Phase 10 map implementation is independent of authentication, marine retrieval,
forecast sample coordinates and risk-engine thresholds. Generated coastline
records must be preserved; the final UI patch does not replace them.

- 40 registered beaches have OSM-derived coastline entries on the reviewed baseline.
- Each beach produces four simulated A–D sections and a single beach-wide indicator
  for synthetic valid model evidence. No simulated zone appears in live mode.
- Valid geometry, label anchors, display reference and fit bounds are checked for
  every registered beach. Missing, unavailable or wrong-beach evidence never
  produces a lower-risk overlay. Confirmed critical-hazard overrides remain visible.
- Mode banner identifies simulated, loading, modelled, unassessed, unavailable
  and confirmed-hazard states; forecast failures are retryable.
- Narrow map containers place the controls and attribution outside the imagery.
  Screen-space fitting and label layout ignore controls that do not overlap it.

Run from the project root:

```powershell
npm test
npm run typecheck
npm run lint
npm run build
npm run build:render
```

The final implementation adds 49 automated checks (315 total on the reconstructed
40-beach baseline). This is not a geographic or operational safety certification.

## Manual sign-off on the actual local/deployed application

Use real configured environment variables locally; do not publish private credentials.
Test both visitor and authority dashboards, and both dark and light themes.

| Check | Expected result |
| --- | --- |
| Desktop and mobile (e.g. 390 px width) | No horizontal page overflow; map title, controls, status and attribution remain readable |
| RK Beach, Mahabalipuram, Om Beach, Suryalanka, Tarkarli, Chandrabhaga | FIT frames the mapped coast; reference point is visible; labels do not overlap at the settled view |
| Toggle demo on/off | Violet demo status, A–D and SIM labels only for simulated overlays; live model indicator is beach-wide |
| Zoom, pan, change basemap, FIT | Labels adapt; hidden labels are disclosed and accessible via zone list |
| Switch beach/state while loading | No previous beach's zones, forecast, or incident records remain |
| Forecast error / unavailable evidence | Unavailable/gray or no model overlay; no lower-risk colour; retry available |
| Confirmed critical hazard | Authority provenance retained, including when the forecast is unavailable |
| Offline/failed tile service | Fallback or unavailable state shown; no misleading geography |
| Select a zone | Reason, provenance, times and limitations remain available |
| Attribution | OSM-derived coastline and basemap credits visible on both sizes |

After confirming the above, commit the already reviewed generated coastline
registry alongside the applied patches and deploy using the existing pipeline.
Inspect the deployed site again. Do not treat prototype assessments as official
warnings or surveyed safety boundaries; public-service launch also requires
appropriate provider terms, operational validation and independent safety review.
