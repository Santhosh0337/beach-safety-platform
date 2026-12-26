# Alai | Master roadmap through Phase 11

## Where the project stands

Baseline: the previously tested Alai Phase 11 Operations patch, including the earlier 11A and 11B changes. Its numbering diverged from the original master prompt. This document uses the original numbering. The rows below separate the existing baseline from this patch and the remaining acceptance work.

| Master phase | Baseline | Changes and remaining checks |
|---|---|---|
| 0 · inspection | COMPLETE AND VERIFIED for the supplied snapshot | Recheck the local branch and working tree before applying. |
| 1 · foundation | React, Vite, TypeScript, Express adapter and health route | Added placeholder-only environment file and setup notes. Node 24, npm 11. |
| 2 · deployment | GitHub, Vercel and Render previously reported working | Current revision not deployed or verified. |
| 3 · identity | Clerk and Atlas, four roles, regional authority scope | Role writes now append the latest 100 changes. Exercise records are role-scoped. Test with separate accounts. |
| 4 · frontend | Alai landing page, themes and responsive navigation | Role cards link into the current layouts. No framework rewrite. |
| 5 · maps | 40 coastline entries reported, Leaflet, GeoJSON, simulated sections | Adds distinct yellow, directory API and optional GeoJSON reference point index. MapLibre/Turf migration and uploaded surveyed zones NOT IMPLEMENTED. |
| 6 · risk | Modelled marine, hazard override and gray fallback | Adds conditional closure override, provisional five colours, weather context and beach history. Zone history, calibrated risk fusion and automatic government feeds NOT IMPLEMENTED. |
| 7 · visitor | Marine, map and report creation | Adds report status, manually sourced notices and SIMULATED DEMO cases. No evidence upload provider configured. No real SOS. |
| 8 · fisherman | Role only | SIMULATED DEMO trips, time validation, single active trip, return, optional one-shot location, restricted/unknown context and overdue inbox. No validated fishing polygon assessment, contact system or background scheduler. |
| 9 · lifeguard | Role only | SIMULATED DEMO assigned queue, acknowledge, en route, on scene, observations, escalation, resolution. Assignment uses an existing lifeguard Clerk ID. No agency integration. |
| 10 · authority | Monitoring, scoped registries, snapshot counts, private advisories | Adds report transitions, simulated assignment and public notice controls. No arbitrary beach/zone editor, crowd/boat feeds or consolidated immutable audit service. |
| 11 · Gemini | NOT IMPLEMENTED before patch | IMPLEMENTED, AWAITING VERIFICATION for scoped categorization and extractive assistance. Requires model access. No generated operational advice or unrestricted narrative advisory explanations. |

This is one reconciliation checkpoint. Phases 12–16 have not been signed off. Existing CSS, icons, routing, Leaflet and Render are preserved. The master prompt's proposed technical stack and endpoint names are not fully matched. No new dependency, credential, real incident, verified boundary or production data is supplied.

## Apply on Windows

Download Alai-Master-Through-11.patch to Downloads. Open the existing repository in VS Code. Stop both servers. Preserve your successful Phase 11 Operations baseline. If it is uncommitted, review git status and commit just those changes first. Do not add secrets. Start in a clean working tree.

~~~powershell
Set-Location C:\Users\santh\Projects\beach-safety-platform
git status --short
git switch -c alai-master-through-11
$p = "$HOME\Downloads\Alai-Master-Through-11.patch"
git -c core.whitespace=cr-at-eol apply --check $p
if ($LASTEXITCODE -eq 0) { git -c core.whitespace=cr-at-eol apply $p }
git status --short
~~~

If checking fails, stop. Check for a previous application, locally changed files, existing .env.example or a missing Operations patch. Do not use --reject or overwrite local files. For a CRLF-only mismatch, check with git apply --ignore-space-change --check first. No ZIP should be extracted over the project. To undo only this patch before editing, run git apply --reverse --check $p and then git apply --reverse $p only if successful. Reversing files never removes database records.

Use npm ci only on a fresh checkout or if dependencies are absent. Run npm test, npm run typecheck, npm run lint, npm run build and npm run build:render. Each must exit successfully. The app expects an existing VITE_CLERK_PUBLISHABLE_KEY. Preserve your real .env. The example is a reference only.

## Configuration

Use the working 11B test database and Clerk development instance. The saved Windows test launcher from the Operations patch takes precedence over .env for database and API address. To save an existing working test connection once, use the Save mode in docs/phase-11-operations.md. The Index command is optional and writes only to the named test database. It creates a reference point collection and indexes, without changing any user roles or coastlines.

~~~powershell
powershell.exe -NoProfile -File scripts/alai-test.ps1 Index
powershell.exe -NoProfile -File scripts/alai-test.ps1 Api
~~~

In a separate PowerShell terminal run:

~~~powershell
powershell.exe -NoProfile -File scripts/alai-test.ps1 Web
~~~

Open http://localhost:5173/tourist and http://localhost:5173/dashboard. Confirm Network uses http://localhost:3000/api/me. If the saved test credentials are unavailable, follow docs/phase-11-operations.md with the working test-only MongoDB URI. Do not broaden production roles.

Optional configuration in the ignored backend .env:
- GEMINI_API_KEY and GEMINI_MODEL. Use a model available to your Google account that supports structured JSON on the Interactions endpoint. Restart Api. Never use VITE_ for either. Without configuration the assistant returns 503 and manual review remains available.
- ADMIN_CLERK_USER_IDS. Comma-separated trusted Clerk IDs. This grants administrative role management too. Publishing additionally requires authority scope for the beach. Never give a general test user production admin rights. Keep the test environment isolated.
- Other settings are documented by name in .env.example. Only the publishable key and API base belong in Vite.

## Verification with separate test accounts

Use fictional examples only. Register separate accounts, sign each in and visit /tourist to initialize profiles. An existing administrator can set test roles in the isolated test database. Use role tourist, fisherman, lifeguard or authority. Only authority takes authorityScope, either the string national or a valid array such as ["TN"]. Sign out and back in after reassignment.

1. Use the same registered beach for each account. With demo zones off, submit a test visitor report and refresh My submitted reports. The authority can move it through review, verification and resolution. A verified high-priority category can affect the test risk response. Check that a second tourist cannot see it.
2. Visitor: create an SOS exercise and a missing-person exercise using only the landmark. No names, case narratives or photos. Check another visitor's inbox is empty. Only the submitting account, in-scope authorities and currently assigned lifeguard should see their permitted views.
3. Authority: open Incidents, assign an exercise to an existing test lifeguard Clerk ID. Check another lifeguard cannot read it. In the assigned account, open Role exercises and acknowledge, go en route, go on scene, record an observation and resolve. Escalate the second and reassign from the dashboard. Refresh the visitor history. No external responder is contacted.
4. Fisherman: choose a recent departure and future return within seven days. Try a duplicate active trip. Decline location sharing and check no point appears. Optionally consent on a test device. Only a rounded point is sent. Revoke it and refresh the authority view. Let the trip go overdue and refresh, then confirm safe return. Refresh the inbox for other beaches. No scheduler or SMS delivery.
5. Test demo mode, sign-out, in-scope and out-of-scope reads and writes. Private registry and exercise actions should disappear in demo mode. Report and registry records stay in separate collections.
6. With approved test-only records in an isolated backend, check unauthorized publication returns 403. A scoped administrator may use the public-notice form only with a checked, applicable government source. Do not invent a real notice. Without suitable evidence use the automated fixtures. Unexpired closure or critical notices take precedence. Refresh both screens after withdrawal. Test the unavailable forecast path and check history separately.
7. Try Suggest category & excerpt on a non-sensitive fictional report. Inspect the outgoing text before consenting. Expect a suggested category and sentences from that record only. Test the disabled path too. A category is a suggestion, never a verification. No credentials, location, missing-person case or exercise text should be sent to the model. The personal-data pattern check is incomplete. Do not enable for real personal data.
8. Check phone and desktop layouts, light/dark modes, keyboard focus and reload. Verify both builds before staging any deployment. Use a Render staging API with a matching Vercel preview origin and the same Clerk instance. Recheck routes there. No real-world emergency reliance.

## Data contracts and limitations

- GET /api/coast lists active beaches. Add ?beachId=marina-chennai for public notices, coastline, static verified zones, modelled wind/gust context and history. POST and PATCH with beachId publish or withdraw separately entered notices. A government URL check only constrains the domain. It cannot verify content. No private registry text is automatically published. Weather is requested from Open-Meteo with km/h units, a four-second timeout and a per-process cache. Weather failure returns null. Review provider terms and quotas before deployment.
- GET /api/field?inbox=1 returns at most 100 open scoped exercises. GET /api/field?beachId=... returns at most 100 local exercises and 50 own report statuses. POST and PATCH with beachId create and transition simulated exercises. MongoDB holds up to 100 history entries per exercise, keeps one active trip per owner and schedules deletion after 30 days. TTL cleanup is asynchronous. Shared position is rounded to 0.01 degree, visible to new reads for under an hour, replaced on update and unset on revoke/return. Previously loaded views need refreshing. No background location collection.
- POST /api/assist accepts kind report or advisory, id and approved=true. The server retrieves description in scope, requests JSON with store=false and allows five requests per account per minute. Only approved non-sensitive text should leave the server. Model output selects category and sentence indexes. It cannot directly update status, risk, notices or dispatch. Provider and policy verification remain local tasks.
- Risk v3 retains the existing severe red model rule and swell/wind-wave escalation. As a prototype decision, complete, unraised forecasts from 1.0 m to below 1.2 m are yellow. Lower is green only with complete evidence, 1.2 m begins orange and 2.5 m begins red. Band scores are illustrative 20, 45 and 75. Red and gray have no numeric score. This is not a continuous or validated safety model. Government feeds are not polled. A manually entered closure or critical notice and qualifying verified visitor report can override risk. Internal hazard drafts, exercises and internal advisories cannot. Separate public model history records successful assessment snapshots by 15-minute bucket, level and provenance, retained up to a 90-day TTL. Recent history is partial and may lag or miss failed writes.
- Manual and automated validation are different. Unit tests use mocked services. Real Atlas, Clerk, Google, Open-Meteo, UI and deployment require local or staging acceptance.

References: https://ai.google.dev/gemini-api/docs/structured-output · https://ai.google.dev/gemini-api/docs/interactions · https://open-meteo.com/en/docs
## File placement

All paths below are relative to C:\Users\santh\Projects\beach-safety-platform. Git applies the exact hunks and creates new files. Existing unrelated content stays in place. No manual file replacement is needed.

| Destination | Action | Purpose |
|---|---|---|
| `.env.example` | Create | Environment names and localhost example |
| `README.md` | Edit | Roadmap link and map status |
| `api/admin/roles.ts` | Edit | Bounded audit events for role changes |
| `api/assist.ts` | Create | Scoped Gemini endpoint |
| `api/coast.ts` | Create | Public directory, notices, history and weather |
| `api/field.ts` | Create | Private exercise CRUD and inbox |
| `api/marine.ts` | Edit | Avoid logging provider secrets |
| `api/risk.ts` | Edit | Closure precedence, history and safer logging |
| `docs/phase-11-master.md` | Create | Roadmap, acceptance and file inventory |
| `scripts/alai-test.ps1` | Edit | Windows test index command |
| `scripts/index-coast.ts` | Create | GeoJSON reference points and secondary indexes |
| `server/assistant.ts` | Create | Extractive JSON validation and Gemini client |
| `server/auth/roles.ts` | Edit | Type role history |
| `server/coast.ts` | Create | Weather validation, notice lookup and snapshots |
| `server/db/mongodb.ts` | Edit | Remove stale lint suppression |
| `server/field.ts` | Create | Role transitions, privacy and trip validation |
| `server/index.ts` | Edit | Mount APIs and sanitize error logging |
| `server/risk/engine.ts` | Edit | Five-band prototype classification |
| `shared/field.ts` | Create | Exercise states and response types |
| `shared/geo/zones.ts` | Edit | Distinct yellow display state |
| `shared/notices.ts` | Create | Notice schema and publication checks |
| `src/CoastPanel.tsx` | Create | Public source cards and administration |
| `src/FieldDesk.tsx` | Create | Role forms, inbox, report review and AI prompts |
| `src/features/map/BeachZoneMap.tsx` | Edit | Fallback colour label |
| `src/features/map/ZonePanels.tsx` | Edit | Five-colour legend |
| `src/features/map/mapPresentation.ts` | Edit | Preserve yellow model band |
| `src/features/map/zoneLabels.ts` | Edit | Map text labels |
| `src/features/monitoring/HazardRegistryPanel.tsx` | Edit | Optional advisory extraction |
| `src/features/monitoring/MonitoringPage.tsx` | Edit | Scoped exercises and notice controls |
| `src/features/monitoring/ReportsPanel.tsx` | Edit | Report review controls |
| `src/landing/RolesSection.tsx` | Edit | Role entry links |
| `src/landing/content.ts` | Edit | Capabilities and prototype copy |
| `src/styles/dashboard.css` | Edit | Responsive workflow controls |
| `src/tourist/BeachView.tsx` | Edit | Visitor integration and demo separation |
| `src/tourist/ReportEntry.tsx` | Edit | Align report length with server |
| `src/tourist/RiskCard.tsx` | Edit | Authority and model labels |
| `src/tourist/TouristPage.tsx` | Edit | Cross-beach inbox |
| `src/tourist/TouristTopBar.tsx` | Edit | Link to exercises |
| `src/tourist/useResource.ts` | Edit | Scheduled inbox and indicator refresh |
| `src/useWrite.ts` | Create | Authenticated mutations and error states |
| `tests/admin-roles.test.ts` | Edit | Audit assertion |
| `tests/geo-zones.test.ts` | Edit | Colour contract |
| `tests/phase11-field.test.ts` | Create | Workflow, weather and Gemini fixtures |
| `tests/phase11-routes.test.ts` | Create | Authentication, isolation and concurrency |
| `tests/risk-engine.test.ts` | Edit | Risk boundary and version expectations |
