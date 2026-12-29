# Handoff: Wayfare on iPhone

State on 28 December 2026.

**Repositories.** `prasadamal/ariyoo-clone` holds Wayfare, the Ariyoo website and the TwoTickets website. `prasadamal/letterboxd-dating-app` holds the TwoTickets phone app and backend; this track doesn't need it. This track works in **ariyoo-clone**, `apps/wayfare-mobile`, the same folder as the Wayfare Android session.

**Until it is out, iPhones have Wayfare in the browser:** `ariyoo.app/wayfare/app` (`apps/wayfare-mobile/WEB.md`), finished on 29 December, live after the owner's yes.

**State: written, never run.** The iPhone code is in `main`. There has been no iPhone build, and nothing has run on an iPhone or in a simulator.

## Where things are

| What | Path in `apps/wayfare-mobile` |
|---|---|
| Owner's steps: Apple account, certificates, keys, first test | `store/IOS_LAUNCH_GUIDE.md` |
| Listing and review notes | `store/app-store-listing.md`, `store/APP_STORE_REVIEW_NOTES.md` |
| Continue with Apple | `src/lib/appleSignIn.ts`; server part `supabase/functions/apple-revoke` (repository root) |
| Live Activity and Dynamic Island | `src/lib/journeyActivity.ts`, `src/ios/JourneyActivity.tsx` |
| Home Screen widget | `src/lib/iosWidgets.ts`, `src/ios/TripWidget.tsx` |
| Settings and permission texts | `app.config.ts`, `eas.json` |

How they behave: `docs/state-machines/WAYFARE.md`, "Continue with Apple" and "iPhone Live Activity, widgets and shortcuts".

## Architecture

- Expo SDK 57. The diary lives in SQLite on the phone and is backed up to the Supabase project `wayfare`. The app works without signal and without an account.
- Bundle ID `app.ariyoo.wayfare`, widget part `app.ariyoo.wayfare.widgets`. iPhone only, no iPad.

## Decisions

- Apple's button is above Google's, on iPhone only. Google signs in through Apple's secure sign-in window, so no Google client for iPhone is needed.
- The Lock Screen shows a timer and the distance only: no journey title, place or coordinates.
- A Live Activity may fail; recording never may because of it.
- Social features are switched off. Video clips are on since 28 December and stay on the phone.
- **Android's native fingerprint must stay `0a94112cc979c6f7394915755f8f16afe4848046` at Expo** (here in the container it reads `268a0ac9e77e52c18d786240893bb4b052033f4d`), or fixes over the air stop reaching the builds on phones. `expo-widgets` is left out of Android for that reason (`package.json`, `expo.autolinking`). Compare it before and after every change: `npx expo-updates fingerprint:generate --platform android`.
- Don't change the version name 1.0.0 for Android.

## Tests

- `npm run verify` in `apps/wayfare-mobile`: 592 unit tests passed on 28 December, among them `apple-sign-in`, `ios-widget` and `ios-widget-layouts`.
- The phone checks (`e2e`) are for Android only: 158 of 158 on 28 December.

## Known issues

- `store/IOS_LAUNCH_GUIDE.md` part 3 sends the owner to the old branch `claude/wayfare-ios`. That branch is fully in `main` and 395 commits behind it: change the link to `main` first.
- `eas.json` still has `REPLACE_WITH_ASC_APP_ID` and `REPLACE_WITH_TEAM_ID`.
- Apple sign-in needs the Apple provider switched on in Supabase. That changes the live server: ask first.
- `apple-revoke` is not deployed as far as the notes say; it needs Apple's key first. Check, then ask.
- Repairs since 7 December were tried on Android only: heights above the sea, starts without a screen, dead connections, typing in panels, voice notes, "Approximate" location, the Restart line. Look at each on iPhone.

## Settings, names only

Supabase secrets to come: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY`. Public values are in `eas.json`. Certificates are kept by Expo.

## Next steps

1. Ask the owner how far they are in `IOS_LAUNCH_GUIDE.md`: is there an Apple Developer account? It is one for both apps.
2. Repair the guide's link.
3. Look up Expo's current limits for iPhone builds. A `simulator` build needs no Apple account and is the cheapest first look. Ask before starting it.
4. Repair what the simulator shows, then certificates, TestFlight, and the owner's own iPhone for route, Lock Screen, widget and Apple sign-in.
5. Screenshots and submission only after the owner's yes.

Everything Android belongs to the Wayfare Android session. Tell the owner before changing shared files such as `app.config.ts`, `package.json` and `src/lib`.
