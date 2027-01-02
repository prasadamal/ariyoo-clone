# Handoff: the next store builds, Wayfare 1.1.0 and TwoTickets 1.7.0

State on 2 January 2027. **Start here** when the owner says "make the new builds", or asks where things are.

## Where the code is

Everything that is finished and not live is on the branch **`claude/sweet-thompson-9h9enz`**, which exists in both repositories. `main` is what is live.

| Work | Repository | Main places | More |
|---|---|---|---|
| Wayfare 1.1.0 | `ariyoo-clone` | `apps/wayfare-mobile`: `app.config.ts`, `patches/`, `modules/wayfare-clip/`, `src/lib/clipShrink.ts` | `docs/state-machines/WAYFARE.md`, "Version 1.1.0"; `WHATS_LEFT.md`, "The next store build" |
| TwoTickets 1.7.0 | `letterboxd-dating-app` | `mobile/app.json`, `mobile/plugins/faster-code.cjs`, `mobile/lib/safeLink.ts`, `mobile/app/+native-intent.tsx` | `CHANGELOG.md`, first entry; `WHATS_LEFT.md`, "The next store build" |
| Film lists, switched off | `letterboxd-dating-app` | `server/routes/lists.js`, `server/services/filmListsService.js`, `mobile/app/film-list.tsx`, `mobile/app/list/`, `supabase/migrations/20270104090000_film_lists.sql` | `CHANGELOG.md`, second entry; `WHATS_LEFT.md`, "Film lists" |

Fresh copies of both web versions are on the branch too (`apps/corporate-web/wayfare/app`, `apps/corporate-web/twotickets`), so **a merge here puts both on ariyoo.app**. They
work with today's servers. They carry repairs that the live ones lack: letters of a search that got lost at TwoTickets' sign-up on small phones, Save after reloading a
page there, and a cursor that left its box when Wayfare's page moved by itself. To bring only these live before the store builds: a branch from `main` with nothing but
those two folders, which leaves the native part alone.

Open drafts of other sessions, not part of this: #133 here (a news line that can be closed), #84 in `letterboxd-dating-app` (Telegram message for a report).

## Rules for going live

The owner has said yes to R8 in the next builds, **not yet to merging or building**. Each of these needs its own clear yes: the merge, the store build, a database script, a quick update.

1. **Merge only right before the build.** Both branches change the native part. From the merge on, quick updates made from `main` reach the new versions only.
2. **Wayfare, before the merge:** the full phone check once more with the newest app. It needs a free place for a test account: five made-up ones left behind by checks have to be deleted
   first, with the owner's yes (`WHATS_LEFT.md`, "The next store build").
3. **Wayfare:** merge, wait for the checks on `main`, then Actions, "Wayfare Play build (GitHub, no Expo build credit)" on `main`. Upload the `.aab` in Play Console.
4. **TwoTickets:** merge (the server updates itself; `FILM_LISTS` is not set, so nothing of the lists shows), then Actions, "TwoTickets Play build (GitHub, no Expo build credit)"
   on `main`. The web version that goes with it is on the branch here; after any further change of `mobile`: `cd mobile && npm run build:web`, copied to
   `apps/corporate-web/twotickets`.
5. **Links that open TwoTickets:** the website needs `apps/corporate-web/.well-known/assetlinks.json` with the SHA-256 of Play's app signing key for `app.ariyoo.twotickets`
   (the owner copies it from Play Console; not secret). Look whether Render serves the dot folder, and whether Google sign-in through the browser still works on a phone.

## Words for Play Console, "Release notes" (at most 500 letters)

Wayfare 1.1.0:

```
A faster, smaller Wayfare.
• Longer and larger video clips, made smaller on your phone by themselves
• Share videos into Wayfare from your gallery or another app
• The camera works on older Android phones again
• Your trip page looks better, and dates set themselves from your photos
• A recorded route goes on when the phone's clock changes
• Many small fixes
```

TwoTickets 1.7.0:

```
A faster, smaller TwoTickets.
• Sharper posters for many more films, also those not out yet
• My Top 10 of 2026: make your list, pick a look, share it
• My month in films and your film personality as pictures
• Film stamps and levels: the more you rate, the better your profile
• Shared links open right in the app
• Many small fixes
```

## How it was tested

- Here: every unit test, types, both web builds, and every browser flow of both apps, the website and Control in Chrome. On GitHub the same in the engines of Safari and Firefox.
- On virtual phones (GitHub, free): `wayfare-apk-github.yml` makes Wayfare's app, `wayfare-device-checks.yml` checks it (`apk_run`, `apk_name`, `api_level`, `checks`);
  `twotickets-device-check.yml` does both for TwoTickets (`api`, `only`). Two runs with the same inputs on one branch: the newer one stops the older one.
- **R8 needs the phone checks.** Unit tests can't see what it breaks. On 2 January it had thrown away Expo's `Field` mark, and then "Restart", the route and the icon's shortcuts
  failed in silence. `extraProguardRules` in both apps keeps it; Expo 58 has that rule itself.
- Results of the last runs: `WHATS_LEFT.md` of each repository.

## Afterwards

- **Expo 58** for both apps, as a step of its own: it closes the last known holes in the building tools, ends a rare standstill on Android 16, and makes `src/lib/refusedCall.ts`
  (Wayfare) and the R8 rule unnecessary.
- The patches in `apps/wayfare-mobile/patches` stop the build when their library gets a new version. That is on purpose: look whether the repair is in it by then.
