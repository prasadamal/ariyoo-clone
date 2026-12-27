# Wayfare release device checks

Use isolated staging accounts and test trips. Run on both signed Android and iOS builds. Passing TypeScript, unit, bundle and SQL/HTTP checks does not prove native behavior.

Record the build version, device/OS, account aliases, result and failure recovery. Do not log tokens, chat contents or precise coordinates.

1. Update over a journal kept without an account (from before 23 Dec 2026): it opens, offers "Sign in", and signing in brings it along. New people see no such choice. Signed in, cold start with no signal hours after the last use opens on the journal, not on sign-in. (`e2e/signin-checks.sh`)
2. Sign in to account A, then switch to B with A's unsynced trips still on the phone. Journal contents stay covered/noninteractive, sync stays paused, and ownership resolution offers retry/sign-out rather than adopting A's data. Test a failed local database read and a rapid A → B → A transition.
3. In the ownership dialog, tap each action repeatedly. Only one operation runs. Test failure/retry. Sign-out stops local recording and clearly preserves any older owner's live link for that owner to revoke.
4. Open the microphone permission prompt, navigate away/cancel while preparation is pending, and confirm the microphone never starts after the screen closes. Tap record/stop rapidly; only one recorder and one saved clip exist. Simulate a save failure and verify an existing moment is retained.
5. Start route recording, then live sharing. Stop each independently; the remaining activity continues. Start/stop rapidly, switch battery/precise mode, deny permissions and force a start failure; persisted intent matches the OS service after retry/restart.
6. End a live link online. Its public API/viewer immediately reports inactive and has null latitude/longitude/accuracy. Retry ending in airplane mode: failure remains visible and local retry information is retained. Sign back into its owner account if RLS denies revocation from a different account.
7. Sign out, delete the account and remove device data while sync/recording is active (separate runs). Native activity shuts down before destructive cleanup. Force each preflight failure; the app must not report completion or wipe first. After success, foreground/restart the app and confirm no late route points or voice clips recreate wiped rows.
8. Check normal sign-in/sign-out, recovery from ownership errors, deep links and modal screens for navigation-before-root-mount errors. Verify screen-reader focus does not enter covered journal content.
9. Set the phone's clock back five hours by hand, as on arrival in another country. A moment written then is still there once it is backed up, and a live link opens with a position and ends after the hours it says.

The local SQLite journal is shared by the installation rather than physically partitioned per account. Separate background JS runtimes and native callbacks require these explicit tests. Production release stays blocked until results are recorded.

## Results

Most of these checks are now automated in `e2e/device-checks.sh` (Maestro flows `10`–`18` in
`e2e/maestro/`, server checks in `e2e/live_check.py`). They run on every APK built on
`claude/wayfare-apk-build` and can be started by hand from **Actions → Wayfare device checks** on any
branch. A second throwaway account is used for the account checks, and both are deleted in the run.

**Run 1 Dec 2026**: APK `e3abfe3` (version 2.0.0, build 4, with the two location fixes below), Android 14
emulator (Pixel 6, API 34). All 50 automated checks pass.
Run: https://github.com/prasadamal/ariyoo-clone/actions/runs/46597572764

| # | Check | Result |
|---|---|---|
| 1 | Guest journal, cold start with no network | PASS: opens the diary, not sign-in |
| 2 | A's journals on the phone, B signs in | PASS: "Journals from another account", A's journeys hidden from screen and screen reader; A → B → A works; B "Start fresh here" removes A's journeys; A signs in on the emptied phone and gets its journeys back from the backup |
| 3 | Ownership dialog tapped repeatedly | PASS: double-tapped Sign out runs once, lands on sign-in |
| 4 | Microphone / voice recording races | Not automated (the CI emulator has no audio). **Still manual.** |
| 5 | Route and live location independently | PASS: both on, the location service runs; closed (force stop) and reopened, it runs again; route off, live keeps it running; live off, it stops |
| 6 | End a live link, online and offline | PASS: offline stop shows an error, the link stays listed and the server still shows it live (nothing claimed); online stop ends it and the public link returns no position |
| 7 | Delete the account while live location runs | PASS: account deleted, location service stopped, its live link gone on the server, the app reopens on sign-in and nothing starts recording again |
| 8 | Sign-in/out, deep links, modal screens, screen-reader cover | Sign-in/out and deep links PASS (flows above); the covered journal is hidden from the accessibility tree. TalkBack focus order: **still manual.** |

Fixed on the way (found by the first runs on APK `d4cc7d6`):
- After the app was closed fully and reopened, a journey kept saying "Recording" while no location
  service ran. Now the service starts again on open (`resumeLocationOnLaunch`).
- After "Account deleted" the location notification kept running until the app was closed (live
  off, then route off, restarted the service in between). Now both are cleared and the service
  changes once (`stopAllLocation`).

Production release is no longer blocked by checks 1–3 and 5–7. The manual parts of 4 and 8 remain.

### Everyday features and shared photos (4 Dec 2026)

APK `d6630e9` (version 2.0.0, build 4): `main` after the Wayfare merge plus test-script fixes only, no
app code changes. Android 14 emulator (Pixel 6, API 34). **All 61 automated checks pass, 0 failed.**
Run: https://github.com/prasadamal/ariyoo-clone/actions/runs/47434413282

| Area | Result |
|---|---|
| Sign-up, plan, expense, second journey, Home swipes | PASS; the keyboard covers neither sheet's button |
| Accounts 1–3 and 5–7 above | PASS, as on 1 Dec |
| Budget: 0 and 12.345 refused with a message; add, tap to change, delete | PASS |
| Packing, a moment's time (when it happened), moving a plan to another day, settings | PASS |
| Photos shared in from other apps: camera JPEG, PNG screenshot, WebP, GIF, HEIC, AVIF, panorama | PASS, all 7 saved as moments; the camera photo lands on the day it was taken |
| Killed in the background, launch with no network, dark mode + 130% text + low memory | PASS |
| Fixes without a store review (expo-updates) | PASS: on, no failed launch |
| 4,000 random taps (monkey) | 0 crashes, 0 freezes, 0 JS errors; 271 MB memory after |

Test fixes on the way (the app behaved in each case): a tap sent while a closing panel's shade
was still fading (it takes taps for about 0.7 s after the panel's title has gone); keys dropped by the
emulator's typing ("12.35" for "12.345", "Musum visit"); a tap or relaunch the emulator lost. The flows
now wait for the screen to settle, retype a bad amount until its message shows, match typed names
loosely, retry a tap once if nothing changed, and re-run a flow once (saying so) if it fails in
under a second.

Still manual: voice notes (4), TalkBack focus order (8), and everything on iOS.

### Final audit (26 Dec 2026)

Branch `claude/audit-dec26`, app code `da30487` (version 1.0.0), built on GitHub. Pixel 6 emulators against the live
server, with throwaway accounts that the run deletes at the end. **Nothing failed.**

| Check | Android 14 (API 34) | Android 16 (API 36) |
|---|---|---|
| All of the above, and: live links that run out, a clock that is wrong, trip links on and off, older days, kinds of expense, notes, taps right after Android closed the app | PASS, 132 of 132 | PASS, 132 of 132 |
| Sign-in up to Google's real page (`e2e/signin-checks.sh`) | PASS, 12 of 12 | Not run |
| Update over the app of 25 Dec | PASS, 22 of 22 | Not run |
| Three cold starts | 4.2, 2.7, 2.3 s | 5.6, 4.8, 4.0 s |
| 4,000 random taps (monkey) | 0 crashes, 0 freezes, 0 JS errors; 188 MB memory after | the same; 218 MB |

Runs: Android 14 and sign-in https://github.com/prasadamal/ariyoo-clone/actions/runs/52002601572, Android 16
https://github.com/prasadamal/ariyoo-clone/actions/runs/52007832531, update
https://github.com/prasadamal/ariyoo-clone/actions/runs/52006721168

Still manual: voice notes (4), TalkBack focus order (8), signing in with a real Google account, a route outdoors on a
real phone, and everything on iOS.
