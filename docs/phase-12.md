# Phase 12 notifications and updates

This is a hackathon simulation. No emergency service is contacted. Never rely on a notification arriving. During a real emergency in India, call 112.

## Install

Use the Phase 11 main branch with the wind fallback (8de38e0). Download Alai-Phase-12.patch to Downloads. No extraction, directory creation or manual replacement is needed. In PowerShell run the following commands one at a time. Stop on a dirty tree, unexpected commit or error.

```powershell
Set-Location "$HOME\Projects\beach-safety-platform"
git status --short
git log -1 --oneline
git switch -c phase-12-notifications
$p = "$HOME\Downloads\Alai-Phase-12.patch"
git apply --ignore-space-change --check "$p"
if ($LASTEXITCODE -eq 0) { git apply --ignore-space-change "$p" }
git status --short
```

Use the existing Phase 11 dependencies and lockfile. Node 24 and npm were used for verification. Only on a fresh checkout run npm ci. No package changes, custom domain or new paid service needed for the inbox.

## Manifest

| Relative path | Action | Purpose |
| --- | --- | --- |
| api/notifications.ts | Create | Authenticated feed, acknowledgement and push preferences |
| server/index.ts | Edit | Mount both API routes and start the background check |
| server/notifications.ts | Create | Scope updates, store receipts and mark overdue trips |
| server/push.ts | Create | Optional Web Push, subscriptions and scheduled delivery |
| scripts/check-updates.ts | Create | One standalone scheduler pass |
| shared/notifications.ts | Create | Inbox and delivery types |
| src/FieldDesk.tsx | Edit | Mount the session-specific inbox beside open exercises |
| src/tourist/useResource.ts | Edit | Reuse polling, visibility refresh and request cancellation |
| src/Notifications.tsx | Create | Inbox, filters, beach selection and opt-in controls |
| src/styles/notifications.css | Create | Responsive controls and scrolling |
| public/alai-push.js | Create | Generic service worker message and click destination |
| src/Notifications.test.tsx | Create | Render and error tests |
| tests/phase12.test.ts | Create | Access, API, timing and provider tests |
| docs/phase-12.md | Create | This guide |

## Configuration and scheduling

Keep MONGODB_URI, MONGODB_DB_NAME, CLERK_SECRET_KEY, VITE_CLERK_PUBLISHABLE_KEY and CORS_ALLOWED_ORIGINS on the API. Keep VITE_API_BASE_URL pointing to the Render API and VITE_CLERK_PUBLISHABLE_KEY on the frontend. Use the existing local .env and test launcher. Restart the server and Vite after patching. After local verification deploy the Render API before the frontend if possible. The nested acknowledgement route requires the Express API. Point the client at that API even in development.

No manual migration. The worker needs MongoDB read/write and createIndex permissions. It creates TTL indexes for notifications (31-day seen receipts) and push_subscriptions (30-day registrations), and a trip lookup index. The only change to existing data is a one-time overdueAt marker on active overdue field_exercises. This records the scheduled due time. It does not change the exercise stage or version. A returned trip may retain the historical marker.

The worker runs at startup and waits one minute between completed passes. If the API sleeps or is offline the timer pauses. Reading the inbox still detects due trips immediately on the next request. For independent scheduling, run the following command every minute from the repository root in a trusted Node environment with dependencies including tsx, the same API environment variables and database access. Set ALAI_UPDATES_WORKER=off on the API only if using that external schedule or intentionally pausing background work. No public cron endpoint is required.

```powershell
node --import tsx scripts/check-updates.ts
```

## Optional browser push

Leave both push variables unset for inbox-only mode. For local testing generate one private P-256 JWK in a private PowerShell session. This command puts it in the current shell environment without printing it. Set a real contact email in place of the example. Start the API from that shell.

```powershell
$env:ALAI_PUSH_JWK = node -e "const pair=require('node:crypto').generateKeyPairSync('ec',{namedCurve:'prime256v1'}); console.log(JSON.stringify(pair.privateKey.export({format:'jwk'})))"
$env:ALAI_PUSH_CONTACT = 'mailto:replace-me@example.org'
```

For production generate a separate pair once. Transfer the single-line private JSON value to Render as ALAI_PUSH_JWK and set ALAI_PUSH_CONTACT there. Protect the values and keep the same key across restarts and workers. Never commit, send, screenshot or prefix the private key with VITE_. Key rotation requires fresh opt-in. No push secret goes in Vercel. Rebuild and restart the API. Confirm /alai-push.js serves JavaScript on the frontend. Use localhost or HTTPS, a supported private browser and a regular profile. In Notifications expand Optional browser push and click Enable. Grant permission explicitly. If the control is missing, check server settings, secure context and browser support. Only supported Google, Mozilla and Apple push destinations are allowed.

One registration per account. Enabling on another browser replaces the previous one. Avoid shared devices. Sign-out does not cancel generic alerts. Disable account push to stop future sends and use browser site settings to remove local permissions. Already submitted messages may still arrive. Subscription URLs are sensitive, stored in MongoDB and excluded from the feed. The worker sends an empty request to the browser provider. The service worker shows generic text only. No report, coordinates, user identifiers or beach names appear in the message.

## Behaviour and limits

- GET /api/notifications uses the signed-in Clerk bearer token. It returns up to 50 latest current items, newest first, plus the last push attempt state and check time. A visible signed-in live page polls every 30 seconds and refreshes on return. Demo mode and anonymous users have no inbox.
- Each source contributes its latest state. Intermediate changes between polls may be combined. This is not an audit log. Existing eligible data may appear new on first use. Current public notices are directory-wide for visitors. Reports cover the last 30 days. Exercises follow their existing expiry. Authorities see their assigned regions, lifeguards see assigned cases and their own reports, and visitors see their own exercises and reports. Never infer safety from an empty inbox.
- POST /api/notifications/:notificationId/acknowledge marks that visible version as seen for the current account only. A changed or unavailable update can return 404. Refresh before retrying. Notifications do not modify field actions, review decisions, risk or dispatch.
- POST /api/notifications stores an opt-in or disables account push. Push is best effort for newer unseen changes after registration. One generic ping per batch, no historical replay or automatic retry after a claimed attempt. The provider may accept, reject or expire a subscription. A timeout or interrupted attempt has unknown delivery. Acceptance never proves device receipt. Acknowledgement is an explicit user action in the app.

## Verify before merging

Run from the project root. Use fictional data and the existing isolated beach_safety_phase11b_test database.

```powershell
npm test -- --maxWorkers=4
npm run lint
npm run build
npm run build:render
powershell.exe -NoProfile -File scripts/alai-test.ps1 Api
```

In a second PowerShell from the same directory run the web launcher.

```powershell
powershell.exe -NoProfile -File scripts/alai-test.ps1 Web
```

1. Open http://localhost:5173/tourist and http://localhost:5173/dashboard in separate profiles. In live mode check the authenticated GET on localhost:3000 returns 200. Sign out and verify the inbox disappears.
2. Register a fictional SOS. Verify the authority sees it within a refresh cycle. Acknowledge the notification and reload. Include acknowledged must show Seen. Verify that the case remains submitted and the tourist's own acknowledgement is unchanged.
3. Assign a lifeguard and confirm the assigned account sees the case. Reassign and verify the old account loses access on refresh. Check another region cannot access it. Resolve using the exercise controls and check the tourist sees a new status.
4. Register a test fishing trip due in two minutes. Leave a tab visible. Confirm the overdue warning after the due time, then confirm safe return and verify the warning clears on both accounts. Check the database marker after a full worker cycle before returning.
5. Change a fictional visitor report to under review. Confirm its owner sees the new status. Check active public notice expiry or withdrawal removes it on refresh.
6. Try a narrow screen. Disconnect the API, check the error and refresh after reconnecting. With optional push enabled, create a new update from a second profile, wait a worker cycle and check the generic message and last attempt state. Disable and verify no further sends. A provider failure must leave the inbox usable.

## Recovery

If the patch check fails, stop and share git status --short, git log -1 --oneline and the exact error. Do not force it. For runtime errors share only sanitized status codes, the failing test or console message, role and browser. Remove all tokens, endpoints, connection strings, personal data and keys.

Before committing, if the patch files are otherwise unchanged, stop both processes and reverse only this patch.

```powershell
git apply --ignore-space-change --reverse --check "$p"
if ($LASTEXITCODE -eq 0) { git apply --ignore-space-change --reverse "$p" }
```

For a committed release revert the dedicated Phase 12 commit and redeploy. Stop any external schedule and remove optional push variables. Existing receipts and subscriptions can expire through TTL. The previous app ignores overdueAt. Disable browser notification permission if desired. Keep unrelated data intact.
