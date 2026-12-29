# Handoff: TwoTickets on iPhone

State on 28 December 2026.

**Repositories.** `prasadamal/letterboxd-dating-app` holds the TwoTickets phone app and backend. `prasadamal/ariyoo-clone` holds the TwoTickets website, the Ariyoo website and Wayfare. This track works in **letterboxd-dating-app**, `mobile` and `server`. It shares both folders with the TwoTickets track (`docs/handoffs/twotickets.md`; read it for the architecture).

**State: not started.** There has never been an iPhone build. iPhone users have the web version at https://ariyoo.app/twotickets/.

## What exists

- The same Expo SDK 57 code as Android. The JavaScript for iPhone is bundled in CI; that proves nothing about a phone.
- `mobile/app.json`: bundle ID `app.ariyoo.twotickets` (can't change after the first upload), iPhone only, scheme `twotickets`.
- `mobile/eas.json`: `production` and `simulator` profiles. `submit.production.ios` is empty.
- Steps for the owner: `LAUNCH_GUIDE.md` 3.4, 3.5 and 4.3. Listing draft: `docs/store/app-store/listing.md`.

## Missing before the first release

1. **Sign in with Apple.** Apple wants a second way to sign in beside Google (guideline 4.8). No code for it exists, in the app or on the server.
   - App: Apple's button beside Google's, iPhone only.
   - Server: check Apple's token, create or find the account, never join two accounts by a hidden email alone (`server/routes/auth.js`).
   - Account deletion must also cancel the Apple sign-in.
   - Wayfare has a working pattern to read: `apps/wayfare-mobile/src/lib/appleSignIn.ts` and `supabase/functions/apple-revoke` in ariyoo-clone. **Don't copy it as it is:** Wayfare uses Supabase accounts, TwoTickets has its own (`server/routes/auth.js`).
2. **Listing.** The draft's name is "TwoTickets: Movie Dating" and sells dating, which is still closed. Play uses "TwoTickets: Film Taste Match". The owner decides.
3. **Privacy.** Privacy manifest and App Privacy answers have to match `docs/legal/PRIVACY_POLICY.md`.
4. **Notifications.** Apple's push key is made with the first signed build.
5. **Things only tried on Android:** Google sign-in through the browser, keyboard, photo picker, sharing, links into the app, the Restart line, `newestWindow.tsx`.

## Decisions

- One code base for both phones. An iPhone change must not break Android: run the Android checks too.
- A new native package changes Android's fingerprint, and quick updates then stop reaching Android build 18. Keep iPhone-only packages out of Android, and compare the fingerprint before and after. Wayfare does this in its `package.json` (`expo.autolinking`).

## Tests

`node scripts/check.mjs`: all green on 28 December. Nothing has ever run on an iPhone or in an iPhone simulator.

## Settings, names only

To come: Apple Team ID, App Store Connect app ID (neither is secret), an App Store Connect API key kept by Expo, and a Sign in with Apple key kept in Supabase's secrets. Never in chat or in the repository.

## Next steps

1. Ask the owner whether the Apple Developer account exists ($99 a year). It is one account for both apps, so ask the Wayfare iPhone track too.
2. Design Sign in with Apple, show the plan, then build it with tests on a branch.
3. Look up in Expo's current documentation how many iPhone builds the free plan has, before promising one. A simulator build needs no Apple account.
4. First simulator run, repairs, then TestFlight. Each build and each upload after the owner's yes.
