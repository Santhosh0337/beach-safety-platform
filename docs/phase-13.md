# Phase 13 — Security hardening and QA

Apply after 12.4, including the Vercel worker route exception. No package changes or database migration. Keep the Render API as VITE_API_BASE_URL. Deploy Render first and then Vercel. Check both deployments before tagging.

## Controls and operating limits

- Protected routes pass only a bearer session token to Clerk. Cookies and proxy-derived verification URLs are excluded. Clerk verification and the existing server-side account, assignment and authority-region checks remain required. The browser role is presentation only.
- Production allows https://beach-safety-platform.vercel.app by default. CORS_ALLOWED_ORIGINS may add exact HTTPS origins separated by commas. Remove unused entries. Loopback clients use a local API, with http://localhost:5173 allowed in development. CORS is independent of authentication.
- Express limits JSON writes to 32 KiB and rejects compressed bodies, non-object roots, excessive nesting, unsafe keys and repeated query parameters. CORS headers precede parser errors. API errors omit stack traces. Vercel headers restrict framing, plugins, base URL changes and device permissions while retaining opt-in geolocation.
- Fixed one-minute windows per process. Express allows 600 reads and 120 writes per client address. Render mode trusts one proxy hop. Confirm the forwarding topology before using another reverse proxy. Shared networks can share limits. Signed-in attempts per user per minute are limited to 12 admin, 20 report, 6 assistant and 60 each for field, notices, registry and notification writes. Gemini retains its existing MongoDB quota. A 429 response from the new limits carries Retry-After in seconds. Do not auto-replay writes.
- Limits reset on restart and are separate across instances. Use a shared limiter before scaling. Express middleware covers the Render API only. If direct Vercel functions are enabled, review them separately and remove unused server secrets from the frontend deployment after confirming every client uses Render.
- MongoDB connects on demand. Concurrent callers share the pending connection and a later request can retry a failed connection. API health checks do not prove database health.
- The GitHub workflow runs on pull requests and pushes to main with synthetic build variables. It does not deploy, require credentials or enforce branch protection. Require its status in repository settings if desired.

## Acceptance before release

1. Run npm test, npm run lint, npm run build and npm run build:render. Use scripts/alai-test.ps1 with Api and Web in separate PowerShell windows for local checks.
2. Signed out, open /tourist#notifications. Check the prompt and Continue browsing. Reopen the link, sign in with a test account and verify that its own inbox expands. Check sign-out, changing accounts and the browser Back button.
3. Repeat docs/role-dashboards.md on test accounts. Verify a second tourist cannot see the first tourist's records, a reassigned case leaves the previous guard's view after refresh and a regional authority cannot manage another region. Check role changes after signing in again.
4. Test the signed-in bell, bulk read, private-device push click, Gemini on a fictional report, overdue return and offline recovery. Never call 112 during a test. Check mobile layouts, keyboard navigation and both themes.
5. After deployment check the production origin, sign-in, health, private data loading and /alai-push.js returning JavaScript. Confirm developer tooling shows the new headers and the expected API host. Verify the GitHub workflow independently.
6. Keep Clerk development keys limited to the hackathon prototype. Configure production credentials and approved origins before a public launch. Keep secrets out of VITE_ variables. Review dependencies and remaining hosting controls separately.
7. If a release fails, restore both previous deployments and revert the Phase 13 commit. No database rollback is required.
