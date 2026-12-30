# Alai dashboard acceptance checks

Apply after the Phase 12 notification changes and the Vercel exception for /alai-push.js.
No new dependencies, secrets or database migrations are required. Deploy the API before the web build so that the batch read action is available.

Use separate browser profiles with existing test accounts and fictional records. Keep push enabled only on a private device.

| View | Check |
| --- | --- |
| Guest | Open /tourist. Switch beaches, check the forecast and map, toggle simulated zones, then switch beaches. The example overlay must reset. The SOS simulation requires sign-in. |
| Tourist | Start a fictional SOS. Confirm My requests opens after a successful save. Submit a fictional report and check its status. The real 112 link must remain separate. Do not dial during testing. |
| Fisherman | Register a short simulated trip. Check Active trip & return after its due time and a polling cycle. Confirm safe return. Verify the returned record appears in Trip history. |
| Lifeguard | Assign a case from an authorized authority account. Check Priority alerts, acknowledge from Assigned cases, move on scene, add an observation, resolve, then reopen from Case history. |
| Authority | Open /dashboard and check all five sections, including roster search, report review, Gemini and analytics. Check a region outside the account scope with a regional account. Private data should stay unavailable. |
| Inbox | Open the bell, track a completed exercise, then mark all as read. Check Show read notifications and verify that an open case stays open. Newly arriving updates should stay unread. |
| Push | Close older Alai tabs after deployment, reopen the website, and trigger a test update. Click the desktop alert and check /tourist#notifications. The signed-in inbox opens without exposing a case identifier on the lock screen. |
| Mobile | Check 360 px and 390 px layouts and keyboard focus in both themes. Switch map tabs repeatedly and check tile alignment. |

The bell counts unread items within the latest 50 updates. An asterisk indicates a truncated feed. Older updates outside this window are untouched. The priority view sorts urgent updates first. Reading any notification only changes inbox receipts.
