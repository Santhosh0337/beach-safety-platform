# Phase 11B — Private hazard registry

## Scope
The new dashboard panel persists private hazard records in MongoDB's `hazard_registry` collection. This is separate from `hazard_reports` (visitor submissions), static/simulated safety zones, and the provisional beach-wide model. A verification action records that an assigned prototype account reviewed evidence; it is not independent verification or official government certification. No records are publicly published or used in the existing risk engine or map. Public integration is reserved for a later phase.

## Lifecycle
- Create: draft, unverified, version 1; server sets actor and dates.
- Verify: explicitly review evidence and enter a reason. Only a fresh draft can be verified.
- Resolve/close: state changes with a reason; both draft and verified records can be closed, including expired records. Closed records cannot reopen.
- Review expiry: computed from the stored expiry time, never interpreted as resolved or safe. For this prototype the expiry must be future and within 30 days after observation; this is an operational review policy, not a validated hazard lifetime. Create a replacement record when evidence changes; no silent editing or hard deletion.
- Every state change atomically increments the version and appends actor, timestamp and reason; the UI exposes history without Clerk identifiers. Stale revisions fail with 409. Simulated mode does not mount the private registry.
- List query returns up to 100 recently updated records for the selected beach; truncation is explicitly disclosed. No paging/search in this increment.

## Endpoints
`GET /api/hazards?beachId=marina-chennai` — scoped list.
`POST /api/hazards` — draft with beachId, title, category, severity, description, evidenceSource, evidenceReference, observedAt, expiresAt (ISO UTC milliseconds).
`PATCH /api/hazards` — id, version, action (verify/resolve), reason.
All require Clerk session bearer tokens and an assigned regional/national authority account. The server uses its own role lookup and registry beach IDs. Other-region update IDs return 404 without revealing the record; outside-region list/create requests return 403. No public read endpoint.

## Local acceptance (isolated DB only)
1. Stop the existing local backend. In its PowerShell project terminal, set `$env:MONGODB_DB_NAME = "beach_safety_phase11b_test"`, then `npm run build:render`, `$env:PORT = "3000"`, `npm run start:render`. The existing URI must have permission for the new test database; do not broaden credentials if this fails. No production database migration is required.
2. In a second terminal use `$env:VITE_API_BASE_URL = "http://localhost:3000"` and `npm run dev`.
3. Sign in and open dashboard; this creates a tourist record in the new test database. In Atlas confirm the database name includes phase11b_test; assign ONLY the project owner's test account an authority role and national scope as in Phase 11A. The original role database is not modified.
4. Select Marina Beach, ensure Demo data Off, open New hazard. Use a clearly labelled TEST ONLY fixture, moderate severity, test inspection source and reference, current/past observation and future expiry within 30 days. Do not claim a real hazard. Save draft. Confirm the draft remains after page reload. Verify with a test-only reason and confirm history; resolve with a separate reason and confirm history after another reload.
5. Toggle Demo data On; registry paused. Restore Off. Set test account scope to ["TN"], refresh access, select Kerala: no private registry request/actions. Check Tamil Nadu remains accessible. Switch test scope back if desired.
6. Test invalid expiry, missing evidence, sign out, and visitor page. No hazard records appear in the public visitor view or change the map/risk.
7. Run npm test, npm run typecheck, npm run lint, npm run build, npm run build:render. Only after acceptance and no test records in the production collection consider deployment.
8. Use the original DB for production only after explicit configuration review. Test database records should remain private and isolated; do not copy them to production.

## Limitations
This phase uses role-based prototype verification, not actual authority identity validation, external evidence validation or independent dual approval. Network failures can leave request outcome uncertain; refresh before retrying draft creation. Tests mock persistence and authentication; actual Atlas integration must be checked locally. No production hazard records are seeded or altered by the patch itself.
