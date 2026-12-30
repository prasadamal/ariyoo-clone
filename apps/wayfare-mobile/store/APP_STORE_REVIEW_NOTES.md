# App Review notes: Wayfare 1.0, first release (iPhone)

> **Before an iPhone release (23 Dec 2026):** "Continue without an account" was removed from the app, so
> these notes are out of date where they mention it. Apple's guideline 5.1.1(v) asks apps whose main
> features don't need an account to work without one, and Wayfare's journal is such a feature. Decide
> then: show that button on iPhone only, or give Apple a reason and a demo login ("Sign-in required").

Paste the "Notes" section below into App Store Connect → Wayfare → the version → App Review
Information → Notes. Untick "Sign-in required": every feature can be tried without an account
(guest mode), and Sign in with Apple needs no demo credentials.

(The Google Play notes are in `APP_REVIEW_NOTES.md`; keep the two telling the same story.)

## Notes (paste this)

Wayfare is a private, offline-first travel journal. No account is needed to use it.

SIGNING IN
• Tap "Continue without an account" to use everything on this iPhone without signing in (guest mode). Nothing leaves the phone.
• Or "Continue with Apple" (Sign in with Apple, "Hide My Email" works) or "Continue with Google". Any Apple ID or Google account works; a new account starts with an empty journal. An account only adds the optional cloud backup.

WHAT TO TRY
1. Journal: Journeys → + → name a journey → Create. Write a moment, add a photo (the system photo picker: Wayfare only receives the photos you pick), record a voice note.
2. Plan, Pack and Budget: the tabs beside Journal. All work offline.
3. Route recording (background location): open a journey → Route → Start recording → allow location "While Using the App". Wayfare never asks for "Always". Recording continues when the app is in the background because the person started it; iOS shows the blue location indicator, and Wayfare shows a Live Activity on the Lock Screen and in the Dynamic Island with the elapsed time and distance. Tap Stop recording in the app to end it. Live-location links (Safety → Live location → "Share live for …"; needs a free account) use the same service and end within 72 hours.
4. Widgets: long-press the Home Screen → + → Wayfare → "Wayfare journey" (countdown to the next journey, or "Day 3 of 7"). Long-press the app icon for shortcuts.
5. Sharing: a journey's ⋯ menu → Share trip link (confirms first; never includes money, routes or voice notes) and Stop sharing trip link.
6. Safety: Journeys → shield icon. SOS opens Messages pre-filled for the person's own emergency contacts; nothing is sent automatically. Altitude guidance is fixed general information, marked "not medical advice"; no health data is collected.
7. Account deletion (signed in): You → gear (Settings) → Delete account → type DELETE. Deletes the account and its cloud data at once. Also on the web: https://ariyoo.app/wayfare/delete-account/
8. Reporting: every public story page has "Report this page", which reaches our Grievance Officer; we can turn a story link off at once.

Privacy policy: https://ariyoo.app/wayfare/privacy/
Terms of use: https://ariyoo.app/wayfare/terms/
Contact: support@ariyoo.app

## Why each permission is asked (for our own checks)

| Permission | When it is asked |
| --- | --- |
| Location While Using | The place of a moment (added by itself while a journey is on, once allowed; Settings can switch it off), Start recording, Share live location, SOS. Never "Always": route recording continues in the background through the location background mode, started by the person, with the blue indicator and the Live Activity showing |
| Camera | Taking a photo for a moment or trip cover |
| Photo library (add only) | Saving photos taken with Wayfare's camera to Photos, if that setting is on. Reading photos uses the system picker, which needs no permission |
| Microphone | Recording a voice note |
| Face ID | Turning on App lock |
| Notifications | Reminders the person turns on (daily diary, packing) |
| Calendar | Only on iOS 16, when tapping "Add to calendar"; iOS 17 and later show the calendar form with no access |

## Things App Review often asks, with answers

- **Guideline 2.5.4 (background location):** recording is started by the person for a journey
  route or a live-location link, is visible the whole time (blue indicator, Live Activity) and
  stops when they stop it. If asked for a video: record the screen while starting a route,
  locking the phone (Live Activity on the Lock Screen), unlocking and stopping.
- **Guideline 4.8 (login services):** Sign in with Apple is offered above Google, the same size.
- **Guideline 5.1.1(v) (account deletion):** in the app (step 7). Accounts made with Sign in with
  Apple also have their Apple sign-in revoked when deleted (needs the server step in
  `IOS_LAUNCH_GUIDE.md`, Part 6, before submitting).
- **Guideline 2.1 (completeness):** everything works in guest mode; nothing is behind an invite.
