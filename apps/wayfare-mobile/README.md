# Wayfare Mobile

**Your journey, journaled. Your people, found.** A travel journal that works offline, plus a
traveller network for finding people heading where you are going — built with Expo (SDK 57),
React Native Paper and Supabase.

## What's in 2.0

**Journal (offline-first, SQLite)**
- Journeys with destination autocomplete (45-place catalog), dates, companions, currency, budget
- Moments with photos (camera or library, compressed), voice notes, mood, weather, geotag + altitude; edit/delete
- Day-by-day **plan** with times, check-off and live daily forecasts
- **Budget**: multi-currency expenses (cached FX rates, offline), category breakdown, budget progress,
  paid-by / split-between companions and minimal **settle-up** transfers
- **Packing** lists that adapt to trip type, altitude and season; add/remove/reset
- **Route**: background GPS recording (battery-saver or precise), map with entry pins, distance,
  elevation gain, high point, elevation profile, GPX/GeoJSON export
- Read-only web share links, “Next up” countdown, phase filters

**Community (Supabase)**
- Profiles with avatar, bio, travel styles, **GPS-verified** distance/altitude and traveller tiers
- Follow travellers; Following / Trending / Latest **feed**; posts with photos, places and verified route shapes; likes, comments
- **Trip matching**: see who is heading to the same place around your dates (opt-in, reciprocal)
- **Travel board**: trek buddies, meetups, ride shares, stay shares → join requests → crew chat
- **Nearby**: opt-in, ~1 km approximate presence for a few hours
- **Destination pages**: guide, best-months strip, forecast, who's heading there, room, upvoted tips, board, posts
- **Chat**: direct messages, crew groups with invite codes/deep links, destination rooms — realtime,
  photos, locations, unsend, mute, members
- Notifications centre + Expo push (Edge Function), unread badges

**Safety**
- One-tap SOS SMS with location (and live link) to emergency contacts stored on the device
- Expiring **live-location links** viewable on the web without the app
- Check-in timer with escalating local reminders, per-country emergency numbers, altitude guide

**Trust & compliance**
- Community guidelines gate, report + block on every kind of content, on-device text filter,
  server auto-hide after 3 reports, in-app account deletion, biometric app lock

## Preview in a browser (for UI work)

```bash
npm install
npm run web        # opens http://localhost:8081
```

Changes you save appear in the browser straight away. The preview runs without the cloud, so no
sign-in is needed: the journal, planning, budget, packing and settings all work, and entries are kept in the browser. Not available in
the browser: the route map (a placeholder is shown), background location, voice notes, notifications and
cloud features, which need the phone app. To try cloud features, copy `.env.example` to `.env.local`
and fill in the Supabase values.

## Architecture

```
app/                    expo-router screens (5 tabs: Journeys, Discover, Connect, Inbox, You)
src/lib/                offline data (localDb, sync, media, location task) + pure logic (split, geo, tiers…)
src/social/             typed API over Supabase RPCs (feed, chat, board, places, connect…)
src/features/           larger screen sections (trip tabs, connect sections, tips)
src/ui/ · components/   design system + shared components
src/content/            destinations, packing templates, safety + guidelines copy
```

- The journal is local-first: every write lands in SQLite (`sync_status = 'pending'`); `syncAll`
  pushes deletes (tombstones) → upserts (batched, edit-safe) → pulls (paginated, last-writer-wins,
  cross-device delete reconciliation, keyset-paginated track points) → media uploads.
- One device holds one account's journal; signing in to a different account offers a clean start
  instead of mixing journals.
- Community features talk to Supabase directly; permissions live in Postgres RLS + RPCs
  (`supabase/migrations`), tested in `supabase/tests`.

## Setup

```bash
cd apps/wayfare-mobile
npm ci
cp .env.example .env.local   # optional — without it the app runs as an offline journal
npm start
```

Backend: follow [`supabase/README.md`](../../supabase/README.md).

## Checks

```bash
npm run typecheck        # TypeScript (run `npx expo start` once to generate typed routes)
npm test                 # unit tests for pure logic (split, currency, places, geo, badges, wrapped…)
npm run test:db          # SQL/RLS test-suite on a local Postgres (see supabase/README.md)
npm run preflight        # before a store build: lists missing or placeholder release values
npm run update:publish -- --channel preview --message "…" --dry-run   # rehearse a fix (README below)
npx expo export --platform android   # full Metro/Hermes bundle
```

## Store builds

```bash
eas login && eas init
npm run build:all
```

**Without Expo build credit:** the GitHub workflow "Wayfare Play build (GitHub, no Expo build credit)"
(`.github/workflows/wayfare-play-aab.yml`) runs Expo's build steps on GitHub (`eas build --local`) and makes the Play
`.aab`, signed with the upload key Expo keeps and numbered from Expo's shared build counter. It needs the `EXPO_TOKEN`
repository secret and runs only from Run workflow.

**Try that very file before it goes to Play:** run "Wayfare device checks" with the number of the Play build's run as
`apk_run` and `wayfare-play-aab` as `apk_name`. The app is made from the `.aab` as Google Play would, with a throwaway key,
so only what hangs on Play's own signature can't be tried (Google sign-in without a browser). `checks = all` signs in two
made-up accounts and the server lets five exist at a time: run one of those at a time.

See `store/SUBMISSION_CHECKLIST.md`, `store/DATA_SAFETY_AND_PRIVACY.md` and `store/APP_REVIEW_NOTES.md`.
"Continue with Google" without a browser (Google's own sheet on Android): `store/GOOGLE_SIGN_IN.md`.

## Shipping a fix without a store review

Store builds include `expo-updates`, so a JavaScript-only fix (screens, wording, logic) reaches
phones in hours instead of waiting for a Play review. Phones check at every start. From store
build 12, the start screen waits up to 10 seconds (`LAUNCH_WAIT_MS` in `app.config.ts`) for a new fix
and opens on it; with no fix or no network it opens as soon as the check ends. A fix that takes longer,
or arrives while Wayfare is open, needs no closing either: Journeys and the sign-in page say "A new
version is ready. Restart", and one tap restarts into it (docs/state-machines/WAYFARE.md, "A new version
is ready"). Builds 11 and earlier open straight away and use a fix from the start after; the line
reaches them with the first fix that carries it.

**A new store build has everything that was in `main` when it was built**, and its own code is newer
than every fix sent before. So merge first and build last: whoever installs it has the newest code
from the first opening.

**The way that works today is Expo's own workflow**, "Wayfare fix to installed apps (production)"
(`.eas/workflows/wayfare-ota.yml`). It runs the unit tests and the script below on Expo's machine,
which has everything the store builds have, and it sends to every installed Play build at once:

```bash
npx eas-cli@27.10.0 workflow:run .eas/workflows/wayfare-ota.yml --ref main
```

Or press Run on expo.dev → Workflows, or ask Claude to start it. Merge the fix to `main` first.

**On GitHub:** Actions → "Wayfare fix without a store review" → Run workflow adds a rehearsal
(**check only**), a slow roll-out and **undo**. It needs two things once: the `EXPO_TOKEN` repository
secret, and `GOOGLE_SERVICES_JSON` on expo.dev (Environment variables, production and preview) with
visibility "Sensitive", not "Secret". Store builds carry that Firebase file and it counts as native
code, so without it nothing matches an installed phone and the run stops with that reason.

**From a terminal** (after `eas login`, with the Firebase file saved as `google-services.json` here
or `GOOGLE_SERVICES_JSON` pointing at it, for the same reason):

```bash
npm run update:publish -- --channel preview --message "Fix: expense totals" --dry-run
npm run update:publish -- --channel production --message "Fix: expense totals" --rollout 20
npm run update:publish -- --channel production --undo --message "Back to the store build"
```

The script (`scripts/publish-update.cjs`) refuses to publish when:

- **the fix would lose the server address.** It builds with the store build's own settings from
  `eas.json` (never the shell or `.env` files) and checks the result talks to Wayfare's Supabase.
- **no store build would receive it.** A fix only reaches builds with exactly the same native code
  (`runtimeVersion: fingerprint`). A new or upgraded native library, a permission, an icon or a
  plugin change in `app.config.ts` needs a new store build instead.

How the big apps do it, and how to do it here:

1. **Try it on a preview build first.** Build one with `eas build --profile preview`. It listens on
   the `preview` channel, so publish there, open the app, tap "Restart" once the line shows, and check the fix.
2. **Roll out gradually** (GitHub or a terminal; Expo's workflow sends to everyone). Start production
   at `--rollout 20`. In the EAS dashboard (Updates), watch launches and failed launches, then raise
   the rollout with `npx eas-cli@27.10.0 update:edit --rollout-percentage 100`.
3. **Undo fast if needed.** To take back only the last fix, undo its commit on `main` and send again.
   **undo** goes further: every phone returns at its next start to the code inside its store build,
   without any of the fixes sent since. `expo-updates` also falls back by itself if a fix crashes
   while starting.
4. **Read which fix a phone runs.** Settings and the crash reports show `0.9.0+1a2b3c4d` (the first 8
   characters of the update ID) on a downloaded fix.

A fix must not change what the app is for, and Play's policies still apply to it. Anything native,
new permissions and every version change still go through a store build.
