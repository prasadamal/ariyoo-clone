# App review notes — Wayfare 0.9, first release (Android)

Paste the "Notes for the reviewer" into Play Console → App content → App access, and choose
"All or some functionality is restricted". Wayfare signs in with Google only, so there is no
username and password to give: the reviewer uses any Google account. Leave the credential fields
empty and say so in the instructions (below).

## Accounts

- **Reviewers and testers:** their own Google account (closed testers already need one to install
  from Google Play). A new account starts with an empty journal.
- **Not for reviewers:** the email sign-in used by our automated phone checks is hidden in the app
  (`wayfare://login?email=1`), and the demo account `demo.traveller@example.com` is only for our
  screenshots and checks. Don't give either to the reviewer: the one instruction is "any Google account".

## Notes for the reviewer

Wayfare is a private travel journal. It works offline; with an account, the journal can be backed up. Sharing a
journey with other people (crew) is switched off in this version.

**Signing in:** tap **Continue with Google** and pick any Google account; no invitation is
needed and a new journal starts empty. Or tap **Continue without an account**: everything works and
stays on the phone. Cloud backup is a choice: with an account, tap the cloud icon on Journeys (or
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
| Location (while using the app) | Adding a location to a moment, Start recording route, Share live location, SOS. Never "all the time": recording continues through a foreground service the user starts. |
| Foreground service (location) | Only while route recording or a live-location link the user started is running |
| Camera | Taking a photo for a moment or trip cover |
| Photos | None: the system photo picker shares only the photos the user picks |
| Microphone | Recording a voice note |
| Notifications | Reminders the user turns on (daily diary, packing) and journey updates |
| Biometrics | Turning on App lock |
