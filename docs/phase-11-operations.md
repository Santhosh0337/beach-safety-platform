# Phase 11 authority operations

Apply after 11B. Keep the Render backend and Vercel client on the same revision.
Deploy the API first. Existing hazard records and /api/hazards remain compatible.
No database migration or seeded records. Clerk authentication and regional scope
apply to GET, POST and PATCH at /api/registries?kind=incident, advisory or hazard.
Append &beachId=... when listing. The 11B wire format and evidence review rules
apply to all three, stored separately in incident_registry, advisory_registry
and hazard_registry. No dispatch, external feeds or public publication.

## Local Windows setup

From the existing backend terminal with the working test environment, stop
the backend and run once:

    powershell.exe -NoProfile -File scripts/alai-test.ps1 Save

This saves a Windows user-protected copy of the current testing URI outside Git.
Use only on your own Windows account. To remove the saved copy:

    Remove-Item -LiteralPath "$env:LOCALAPPDATA\Alai-Phase11-Test.xml"

Run in two project terminals on each restart:

    powershell.exe -NoProfile -File scripts/alai-test.ps1 Api
    powershell.exe -NoProfile -File scripts/alai-test.ps1 Web

If you prefer no saved credentials, use the existing 11B manual launch procedure.
Check localhost:3000/api/me and the test assignment before entering test records.

## Acceptance

1. Select a registered beach with demo off. Create a clearly marked fictional incident.
   Reload, check its evidence, verify with a test reason, then close and check history.
2. Repeat for internal advisories. Confirm neither shows in the other register or the public view.
3. Search by reference and filter by status. Refresh analytics after changes.
   Snapshots and filters cover the latest 100 per registry. Counts are private
   record summaries, not risk estimates. Expiry is evaluated at snapshot time.
4. Verify a draft past its review time cannot be verified. Attempt a second
   update in a stale tab and expect a conflict. Check an out-of-scope beach,
   demo mode and sign-out hide private registries and analytics.
5. Settings jumps to existing region, beach and demo controls. Navigation within
   the current beach preserves forms. Switching beaches discards unsaved inputs.
