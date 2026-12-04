# What's left — Wayfare

Last updated: 4 Dec 2026. **Merged to `main`** (commit `44c9060`). `main` now has everything: this
branch's work (over-the-air fixes, native Google sign-in, the deep-check fixes) and the other session's
(one PDF journal, pages on ariyoo.app, Expo SDK 57 bug-fix updates).

TwoTickets is handled in its own session ("TwoTickets", branch `claude/twotickets` in
`prasadamal/letterboxd-dating-app`) and isn't covered here.

## Where we stand

### Checks
- **Unit tests:** 278, all pass, in three time zones (UTC, Los Angeles, India). Type-check is clean.
- **Web preview:** about 35 screens opened with no errors. Form checks confirmed: journey name
  required; budget can't be 0, have more than 2 decimals or be too big; UPI; feedback.
- **Android emulator (Pixel 6, Android 14), latest run** on build `d24fe1b`:
  https://github.com/prasadamal/ariyoo-clone/actions/runs/47348285374
  - Passed: sign-up; plan; expenses; keyboard not covering buttons; two accounts on one phone;
    restore from backup; route + live location (on, off, closed and reopened, offline, screen off);
    budget add/edit/delete with validation; moving plan items between days; settings (dark, light,
    auto); **photos shared in from other apps in all 7 formats** (camera JPEG, PNG screenshot, WebP,
    GIF, HEIC, AVIF, panorama), the camera photo landing on the day it was taken; killed in the
    background; no network; dark mode + 130% text; 4,000 random taps with 0 crashes and 0 freezes;
    account delete; guest diary offline.
  - Failed (2): **Packing** and **Moment time**. Both were mistakes in the test scripts, not app
    bugs (one pressed Back by accident; one typed the time into the wrong box). Both scripts are
    fixed, and a new run is going: https://github.com/prasadamal/ariyoo-clone/actions/runs/47398846327

### Fixed or added in this deep check
- Moments: set **when it happened** (day + 24-hour time, or Morning/Noon/Evening) when writing it up
  later; change it afterwards from Edit; a time in the future is refused; money spent at the moment
  moves with it.
- Expenses: **tap to edit** (amount, category, note, day); added after the trip, they go on its last
  day by default; any day can be chosen.
- Plan: move an item to **another day**.
- Route: a completed journey keeps its route as it is (it says so and how to reopen); recording after
  the journey's dates asks first.
- **"Discard changes?"** before leaving New journey, Edit journey or Edit moment with unsaved changes.
- New journey: the currency follows the destination until you choose one yourself; dates show the
  year when it isn't this year.
- App lock: turning it **off needs your fingerprint/PIN**. Emergency contacts: confirm before removing,
  length limits, SOS name saved as you type.
- Camera menu fits Android's 3-button limit; the money button shows the journey's currency (₹, $, €, £, ¥).
- After saving a moment the keyboard closes so the new moment is in view.
- **Deleting a moment, photo or journey now deletes its files from the phone too** (before, the files
  stayed and took space). A careful once-per-launch sweep removes leftovers.
- **Photos shared in from the gallery land on the day they were taken** (read from the photo), and the
  journey from that day is picked for you.
- Small: a shared file opened as a link goes home instead of "not found"; "1 photo" not "1 photos"
  for screen readers; the APK audit prints the signing SHA-1.

## What's left

### Needs you
1. ~~Say go to merge Wayfare to `main`.~~ Done.
2. **Google sign-in on the Play build:** add the Play App Signing **SHA-1** (Play Console → App
   integrity) to the Android OAuth client in Google Cloud (see `apps/wayfare-mobile/store/GOOGLE_SIGN_IN.md`).
   Without it, "Continue with Google" fails on the store version only.
3. **`CI_SIGNUP_SECRET`** isn't set in the repo's Actions secrets. The checks still pass, but they warn
   about it every run. Add it, or tell me to drop the warning.

### For me (or next session)
4. **Confirm the phone checks are green on `main`** after the merge (the first run of the merged
   app): https://github.com/prasadamal/ariyoo-clone/actions/runs/47399598998
5. **Record the results** in `apps/wayfare-mobile/store/DEVICE_ACCEPTANCE.md` (new section: everyday
   features and photo formats).

### Still manual (can't be automated on the CI emulator)
6. **Voice notes:** microphone permission, quick start/stop, saving (the emulator has no audio).
7. **TalkBack** focus order on a real phone.
8. **iOS:** nothing has been run on an iPhone; the builds and checks are Android only.

### Known limits (fine for now, worth knowing)
- Video clips are on hold (photos, words, voice notes and money work).
- Only camera **JPEG** photos say when they were taken; HEIC, PNG and WebP shares use the time of sharing.
- Social features (feed, chat, board) are switched off. If they come back, one chat menu can have more
  than Android's 3 buttons.
- New journey shows the "name needed" message twice (next to the name and next to the button far
  below). That's on purpose, so you see it wherever you are.

### Suggested next improvements
- **Crash reports:** `@sentry/react-native`, to see real-world crashes with stack traces.
- **Long journals:** `@shopify/flash-list` for faster scrolling through hundreds of moments.
- **Faster settings/storage:** `react-native-mmkv` in place of AsyncStorage for small values.
- **Tickets and bookings:** `expo-document-picker` so PDFs (tickets, hotel bookings) can be attached to a
  journey.
- **Offline banner:** `@react-native-community/netinfo` to say clearly when you're offline and what
  will sync later.
- **Screen tests:** `jest` + `@testing-library/react-native` for component tests on top of the unit tests.
