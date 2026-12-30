# App review notes — Wayfare 1.0.0, first release (Android)

Play Console → App content → App access: choose "All or some functionality is restricted" and keep the
demo email login there (Amal's decision, Dec 2026). The reviewer page ariyoo.app/wayfare/review/ opens
Wayfare's email sign-in (`wayfare://login?email=1`), where the reviewer enters that email and password.
Google sign-in also works with any Google account. Using Wayfare without an account is no longer
offered (Amal, 23 Dec 2026), so the App access text in Play Console must not mention it.

## Accounts

- **Reviewers:** the demo email login from App access (via the reviewer page), or their own Google account.
- **Testers:** their own Google account (closed testers already need one to install from Google Play).
  A new account starts with an empty journal.
- Credentials live only in Play Console's App access fields, never in this repository. Don't delete that
  account, change its password or take the email sign-in out of the app while Google may still review it.

## Notes for the reviewer

Wayfare is a private travel journal. It works offline; with an account, the journal can be backed up. Sharing a
journey with other people (crew) is switched off in this version.

**Signing in:** open https://ariyoo.app/wayfare/review/ on the test phone and tap Open Wayfare
sign-in, then enter the email and password given above. Or tap **Continue with Google** and pick any
Google account; no invitation is needed and a new journal starts empty. After signing in, everything works with no
signal and stays on the phone. Cloud backup is a choice: with an account, tap the cloud icon on Journeys (or
the Cloud backup switch in Settings) and confirm to back up.

1. **Journal:** Journeys → + → name a journey (for example "Test trip") → Create. In its Journal:
   write a moment, add a photo
   (system photo picker), record a voice note. Swipe the moments sideways to change day.
2. **Plan / Notes / Budget:** the tabs beside Journal (the packing list is inside Notes). All work offline.
3. **Route recording (foreground service, location):** Route tab → Start recording → allow
   location *While using the app* (the only location access Wayfare asks for). A notification
   shows while recording, with the screen off too. Tap Stop recording to end.
4. **Sharing:** the journey's ⋯ menu → Share… → Make a trip link (asks to confirm first; never
   includes money, routes or voice notes). The same sheet has Turn off the trip link.
5. **Account deletion:** You tab → gear (Settings) → Delete account → type DELETE. Deletes the
   account and its cloud data at once. Web: https://ariyoo.app/wayfare/delete-account/
6. **Safety:** Journeys → shield icon: SOS opens the SMS app pre-filled for the user's own
   emergency contacts; nothing is sent automatically. Live-location links are user-started and
   end within 72 hours.
7. **Altitude guidance (Safety screen):** fixed general information, labelled "not medical
   advice". No health data is collected.
8. **Reporting content:** every public story page has "Report this page", which emails the
   Grievance Officer with the link's id; admins can turn a story link off at once.

Privacy policy: https://ariyoo.app/wayfare/privacy/
Terms of use: https://ariyoo.app/wayfare/terms/

## Why each permission is requested

| Permission | When it is requested |
| --- | --- |
| Location (while using the app) | The place of a moment (added by itself while a journey of yours is on, once location is allowed; Settings can switch it off), Start recording route, Share live location, SOS. Never "all the time": recording continues through a foreground service the user starts. |
| Foreground service (location) | Only while route recording or a live-location link the user started is running |
| Camera | Taking a photo for a moment or trip cover |
| Photos | None: the system photo picker shares only the photos the user picks |
| Microphone | Recording a voice note |
| Notifications | Reminders the user turns on (daily diary, packing) and journey updates |
| Biometrics | Turning on App lock |
