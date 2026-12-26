# Alai Phase 11A — authority access and regional scope

## What changes
- Clerk authenticates session bearer tokens from the existing production frontend, localhost:5173 and any explicitly allowed preview/custom frontend origins in CORS_ALLOWED_ORIGINS. Cookie-only requests no longer authenticate the protected API. The frontend already sends a bearer token.
- MongoDB user_roles is the role source. A unique clerkUserId index is required; duplicate records cause private access to fail closed. New users are tourists.
- An authority must have an explicit authorityScope: "national" or a nonempty array of valid region codes (e.g. ["TN", "PY"]). Missing/invalid scope grants no authority report access, even if role is "authority". Other roles grant no authority access. Role demotion clears scope.
- /api/me returns userId, role and authorityScope; /api/admin/roles accepts authorityScope only for the authority role. The server-only ADMIN_CLERK_USER_IDS allowlist still controls assignment; authority status alone cannot assign roles.
- GET /api/reports optionally accepts beachId and filters by allowed active beach IDs in the database before sorting/limiting. PATCH uses the allowed beach IDs in every read and write, including the optimistic-concurrency check. Missing and out-of-scope report IDs both return 404 to scoped reviewers. POST stays open to valid signed-in accounts and never trusts client-submitted identity/status.
- The authority dashboard checks /api/me before mounting the monitoring page. When a session changes, private components unmount. Users can inspect public forecasts for any registered region after entering; private report panels are restricted to assigned beaches, and the backend checks every protected request. Public visitor forecasts and demo geometry are unchanged.
- A prototype role assignment is not proof of government authority. No emergency service is connected.

## Before deployment
1. Back up the user_roles collection in your private MongoDB database. Inspect existing authority accounts and explicitly approve the intended regional assignment for each. Do not infer national access from a pre-existing authority role.
2. If you use a Vercel preview or custom frontend domain, add its exact origin to Render's existing CORS_ALLOWED_ORIGINS (comma-separated). No wildcard. The production URL and local Vite port 5173 are already included.
3. Confirm the Render DB service account can create the unique index on user_roles.clerkUserId. If duplicate records or an incompatible old index exist, resolve them with the database owner before deployment; do not automatically delete any role records. The app will refuse private accesses rather than pick an ambiguous record.
4. Deploy the updated backend to Render and the frontend to Vercel from the same commit. Confirm both builds are ready before completing acceptance. No new environment variable required.

## Assign an existing test authority
Use the existing admin-only POST /api/admin/roles with a valid session bearer token from an account already in ADMIN_CLERK_USER_IDS. Request body examples (replace user ID with the actual Clerk ID, not email):
```json
{"clerkUserId":"user_EXAMPLE","role":"authority","authorityScope":["TN"]}
```
For a deliberately approved national prototype administrator:
```json
{"clerkUserId":"user_EXAMPLE","role":"authority","authorityScope":"national"}
```
Demote: {"clerkUserId":"user_EXAMPLE","role":"tourist"}.
Do not paste tokens or private database credentials into chat or commit them.

Alternatively, for the project owner only, use MongoDB Atlas Data Explorer with your existing access:
- Sign into Alai with your own test account, navigate to the authority dashboard, and wait for the access-denied screen (this calls /api/me and creates the tourist role record).
- In Clerk Dashboard, copy the exact user ID for that account. In Atlas, open the application's database (MONGODB_DB_NAME) and the user_roles collection. Find exactly one document where clerkUserId matches that ID.
- Edit only that test user's role to the string "authority" and authorityScope to the array ["TN"] for Tamil Nadu, or the string "national" only if you explicitly want nationwide prototype access. Preserve the existing ID and other fields; do not replace the collection. Direct database operator edits are outside the API's assignment audit, so record the change privately.
- Return to Alai and select Check access again. Never grant real official authority solely on the basis of self-signup.
- To revoke, use the admin endpoint; if manually operating Atlas, set role to "tourist" and authorityScope to null.

## Acceptance checklist (local/staging, then production)
- npm test; npm run typecheck; npm run lint; npm run build; npm run build:render.
- Signed out: open /dashboard, see sign-in gate; public /tourist still loads forecast and live/demo maps.
- New signed-in tourist: dashboard shows access required; /api/reports GET and PATCH return 403; can still submit a non-emergency test report in an isolated test database.
- Assigned TN authority: dashboard displays Tamil Nadu assignment. Marina report panel loads; selecting RK Beach shows outside region (public forecast still available). Direct GET /api/reports?beachId=rk-beach returns 403. PATCH of a known AP test report ID returns 404 and does not change its status.
- Assigned national prototype authority: report list works in both regions. No new privilege is granted merely by choosing a state.
- Legacy authority without authorityScope: access denied. After demotion, reload/check access again: no private reports. Sign out/session switch unmounts private content immediately. Already viewed data cannot be retroactively removed; permission revocation is checked on the next API request.
- Use an isolated/staging database for creating or changing reports. Do not submit fabricated hazards to the production system.
- Production /api/health only verifies reachability, not DB/Clerk. Verify /api/me and scoped report APIs with actual authorized and unauthorized test sessions.

## Limitations
This is a locally tested implementation, not a completed production security assessment. Live Clerk/MongoDB authentication, roles and regional assignments require acceptance in your environment. The current assignment record holds the last updatedBy/updatedAt, not a full role-change history. Lifeguard and fisherman permissions/workflows are not implemented yet. No official verified safety records are created by this patch.
