# Handoff: TwoTickets app, backend and website

State on 28 December 2026.

**Repositories.** `prasadamal/letterboxd-dating-app` holds the TwoTickets phone app and backend, and the source of the web version. `prasadamal/ariyoo-clone` holds the TwoTickets website (the copied web version and the policy pages), the Ariyoo website and Wayfare. This track works mostly in **letterboxd-dating-app**.

**Scope.** Android app, backend, web version. iPhone: `docs/handoffs/twotickets-ios.md`.

## Where things are

| What | Path in letterboxd-dating-app |
|---|---|
| Phone app and web version (Expo SDK 57, Expo Router) | `mobile/app`, `mobile/components`, `mobile/lib` |
| Server (one code base for both hosts) | `server`, `server/edge.js` |
| Database | `supabase/migrations` |
| Admin page | `admin`, `src` |
| How it all fits, and what is left | `AGENTS.md`, `WHATS_LEFT.md`, `CHANGELOG.md`, `docs/state-machines/README.md` |

In ariyoo-clone: `apps/corporate-web/twotickets` (web version), `apps/corporate-web/twotickets-admin`, `apps/corporate-web/legal/twotickets` (policies).

## Architecture

- The server is the Supabase function `api` (project `moviematch`). **It deploys itself from `main`** when server files change (`supabase-function.yml`, `docs/supabase-function.md`).
- A copy runs on Render (`reelmates-api-kshi`) for app versions before build 16. Keep it until nearly everyone has a newer build.
- Web version: `cd mobile && npm run build:web`, or the `twotickets-web` file of the workflow run. It is copied by hand into ariyoo-clone. Its last copy there is of 29 December (live after the owner's yes).
- Quick updates over the air start with build 17 (`docs/production/QUICK_UPDATES.md`). Older builds can't get them.

## Decisions

- Google is the only way to join. "Tester login" behind "Trouble signing in?" is for store reviewers.
- Dating stays closed until the owner opens it by hand on the admin page.
- Reports are handled by the owner; the policies promise 24 hours, and 2 hours for intimate or impersonating content.
- "A new version is ready. Restart" is offered, never forced.
- Supabase is on the Pro plan since 28 December: daily database copies, kept for seven days, without files.

## Builds

- Play had build 15 at the last check. Whether the owner has uploaded build 16 or newer is not known here: ask.
- Version 1.6.10 is in `main`. **Build 18 is ready**, made on GitHub on 28 December from `main` 4612a97: Actions, run 52327342233, file `twotickets-play-aab`, until 11 January 2027. It took number 18 because an earlier run used 17.
- Its workflow checked the upload key and the notification settings. Nobody has opened the file to compare its code yet.
- Runtime version of build 18: `247a93ba52e9a0ee7c124c43dd6583685c6399d2`. A quick update has to match it.
- `twotickets-aab-play.yml` makes Play files on GitHub without using an Expo build. Expo's free builds are used up until 1 January.

## Tests

- `node scripts/check.mjs` before every push (about two minutes).
- 28 December, `main` 832754d: 247 app tests, 96 server test modules, web version in three browser engines, 79 of 79 phone steps on Android 14 and on 16. All passed. Later commits changed only the Play build workflow and its notes.
- Never tried: a real phone.

## Known issues

- `react-native-reanimated` 4.5.1 can very rarely freeze an app on Android 16 after quick changes of text or display size. Measured in Wayfare, which uses the same library. The repair comes with Expo SDK 58.
- Two test runs on Android 14 ended with an empty page and were never explained.
- Android 8: the film search wants one more tap because of the keyboard.
- No email key is set, so new reports don't send an email. The reminder key is missing too.
- The deck looks at 300 people at most per request (`WHATS_LEFT.md`, "Later").

## Settings, names only

- Supabase function: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_API_KEY`, `OMDB_API_KEY` are set. Missing: `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`.
- GitHub: `EXPO_TOKEN` is set; `TWOTICKETS_CRON_SECRET` is missing.
- Firebase file: `GOOGLE_SERVICES_JSON` on expo.dev, visibility Sensitive.
- Expo project slug `reelmates`; Android package `app.ariyoo.twotickets`. Public values are in `mobile/eas.json`.

## Next steps

1. Open build 18 and check that it holds the newest code. Ask the owner which build is on Play.
2. On the day build 17 or newer goes to testers: merge pull request #106 in ariyoo-clone with that day's date, after the owner's yes.
3. The owner in Play Console, with that build: Device IDs in Data safety, and the App access text ("Trouble signing in?", then "Tester login"). Trader status by 1 February 2027.
4. The owner decides on `api.ariyoo.app` ($10 a month at Supabase).
5. Pull request #84 (Telegram message for a new report) waits for the owner.
6. The rest of `WHATS_LEFT.md`, in its order.
