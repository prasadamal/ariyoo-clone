# Handoff: TwoTickets on iPhone

State on 29 December 2026.

**Repositories.** `prasadamal/letterboxd-dating-app` holds the TwoTickets phone app and backend. `prasadamal/ariyoo-clone` holds the TwoTickets website, the Ariyoo website and Wayfare. This track works in **letterboxd-dating-app**, `mobile` and `server`. It shares both folders with the TwoTickets track (`docs/handoffs/twotickets.md`; read it for the architecture).

**State: written, and gone through on a simulated iPhone. Not merged, not in the App Store, never on a real iPhone.** It is on the branch `claude/sweet-thompson-9h9enz` of letterboxd-dating-app. iPhone users have the web version at https://ariyoo.app/twotickets/.

**The check on 29 December** found two faults, corrected the same evening: half of the report's text box lay behind the keyboard, and Google's library was still in the app. The run that has to confirm the corrections is on the Actions page of letterboxd-dating-app.

## What exists

- **Sign in with Apple:** Apple's button above Google's, Connect in Settings, the server's check of Apple's token, and the end of the Apple sign-in when an account is deleted. Two accounts are never joined by an email Apple made up. The server runs without the new database column; only Apple's own routes then answer that it isn't set up yet.
- **The iPhone's own settings:** `mobile/scripts/iphone-config.cjs` (privacy file, reasons for photos and Face ID, Apple sign-in). They join iPhone builds only (`TWOTICKETS_IPHONE=1` in `eas.json`).
- **Google** opens its page in Apple's secure sign-in sheet. Google's own library is left out twice: `mobile/react-native.config.js` and `expo.autolinking.ios.exclude` in `mobile/package.json`. The first alone did not keep it out.
- **Typing:** `RoomScroll` in `mobile/components/ui/Keyboard.tsx` brings the box being typed in above the keyboard. Android does that by itself.
- **The check on a simulated iPhone:** `twotickets-ios-check.yml`, started by hand on the Actions page. "checks" goes through the app, "pictures" makes the App Store pictures. It uses made-up people and a stand-in server.
- **App Store texts and notes for Apple's reviewers:** `docs/store/app-store/` in letterboxd-dating-app. The owner's steps, one by one: `IPHONE_LAUNCH.md` there.

## Decisions

- One code base for both phones. An iPhone change must not break Android: run the Android checks too.
- Android's fingerprint must not change through iPhone work, or quick updates stop reaching the Android versions people have. Compare it before and after (`docs/production/QUICK_UPDATES.md` there).
- Name in the App Store, as proposed: "TwoTickets: Film Taste Match", like on Play. The owner confirms it when making the entry.

## Tests

- `node scripts/check.mjs`, and `twotickets-device-check.yml` for Android.
- `twotickets-ios-check.yml` builds the real app for a simulated iPhone. What it can't show: Apple's sign-in to its end, notifications, the camera and speed. They need a real iPhone and the finished Apple account.
- GitHub is sometimes short of its Macs: the run then ends after 15 minutes without having started. Start it again. The Intel Macs are too slow for this check.

## Settings, names only

`APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` in Supabase's secrets, typed in by the owner. Later: the App Store Connect app ID (not secret), and an App Store Connect API key kept by Expo. Never in chat or in the repository.

## Next steps, each after the owner's yes

1. Merge the branch in letterboxd-dating-app. The server updates itself; Android and the web stay as they are.
2. The new column on the live database: `supabase/migrations/20261225140000_apple_sign_in.sql`.
3. The owner's part: Apple Developer account ($99 a year, once for both apps), certificates, App Store entry, Apple's key.
4. First real iPhone build at Expo (it uses build credits), to TestFlight. Try the list in `IPHONE_LAUNCH.md`, part 5.
5. Submission.
