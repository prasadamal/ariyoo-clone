# Wayfare state-machine inventory

Reviewed source: `prasadamal/ariyoo-clone` main at `fb4a2460fc3f209ea644195d5e9c730b1ed4dc5d`. The older PR #5 diverges from main; this work preserves the newer traveller-network implementation and does not merge that older branch.

Decision: preserve SQLite formats, Supabase RPC/RLS authority, privacy defaults and public context methods. Extract small typed transition models where several flags must agree. Keep independent form inputs simple. Avoid a global machine or a new framework. Names below describe conceptual states unless a source already defines an enum.

| ID / flow | Sources | States / transitions | Guard and decision |
| --- | --- | --- | --- |
| W01 Startup / onboarding | `apps/wayfare-mobile/app/index.tsx`, `src/lib/onboarding.ts`, `app/onboarding.tsx` | hydrating → first-run / complete → journal / login | Onboarding completion is persisted; cloud absence must preserve offline journal mode. Keep. |
| W02 Auth / guest / confirmation / reset | `src/context/AuthContext.tsx`, `app/login.tsx`, `app/register.tsx`, `app/forgot-password.tsx`, `src/lib/session.ts`, `src/lib/googleSignIn.ts`, `src/lib/appleSignIn.ts` | restoring → signed-out / guest (older phones only) / signed-in (also with a token that can't be renewed yet) / offline-only; signup → confirmation-needed / session; Google / Apple sheet → token → Supabase session / cancelled / error | Keep Supabase authority. One provider sign-in at a time (synchronous guard on the auth screen). Follow-up: hydration errors, reset recovery deep link, stale account profile responses. |
| W03 Local journal ownership | `src/context/AuthContext.tsx`, `src/lib/sync.ts` | unowned → adopted; owned-by-self → allowed; owned-by-other → conflict → explicit wipe/signout | Never silently adopt another user's journal. Sync run has its own owner/session check. Follow-up: coordinate ownership resolution, wipe and all in-flight writes across account changes. |
| W04 Profile / community consent | `src/components/GuidelinesGate.tsx`, `src/social/profiles.ts`, `app/guidelines.tsx` | unknown → fetched / offline-cached; guidelines missing → accepted | RLS/RPC remains authoritative. Follow-up: explicitly represent profile loading before showing community forms. |
| W05 Biometric lock | `src/context/AppLockContext.tsx`, `src/lib/settings.ts` | checking → disabled / locked → authenticating → unlocked / cancelled; background → locked | Hardware/enrolment/prompt are asynchronous. A setting or a phone that doesn't answer keeps it closed (Dec 2026). |
| W06 Sync orchestration and status | `src/context/SyncContext.tsx`, `src/lib/syncState.ts`, `src/lib/sync.ts` | paused / idle → syncing → success / partial / error → retry | **Changed:** one explicit status model; same-account callers share work, other-account callers do not receive its result, stale account/attempt completions ignored, partial errors do not update successful-backup time. Existing context booleans retained as projections. |
| W07 Row replication / merge | `src/lib/localDb.ts`, `src/lib/sync.ts`, `src/lib/syncRules.ts` | pending → pushed → synced; remote newer → merged; pending local edit → protected | Preserve updated_at guarded acknowledgement and pending-edit precedence. A trip link goes up only when it was changed on this phone. |
| W08 Deletion / tombstone | `src/lib/localDb.ts`, `src/lib/sync.ts` | local delete → tombstone pending → remote delete → tombstone cleared | Deletes precede pushes; failed deletion remains retryable. Keep. |
| W09 Track sync cursor / pages | `src/lib/sync.ts` | starting cursor → page fetched → locally inserted → cursor advanced → next page / complete | Cursor uses created_at + id; preserve owner reset and page boundaries. Keep. |
| W10 Media replication | `src/lib/media.ts`, `src/lib/sync.ts`, `src/lib/upload.ts` | local file → upload → storage path → metadata write → synced; failure → retry path | Uploaded bytes and metadata commit are separate states. Keep existing metadata retry; follow-up: coordinate concurrent local edits and cleanup. |
| W11 Trip creation / editing | `app/trip/new.tsx`, `app/trip/edit/[id].tsx`, `src/features/trip/TripForm.tsx` | draft → valid/invalid → saving → saved / error | Destination-derived defaults must not overwrite explicit edits. Keep. |
| W12 Trip status / calendar phase | `src/lib/localDb.ts`, `app/trip/[id].tsx`, `src/lib/format.ts`, `app/(tabs)/index.tsx` | active ↔ completed; date-derived upcoming/current/past; cancelled excluded from matching | Stored status and calendar phase are separate dimensions; preserve both. |
| W13 Trip privacy / link sharing | `src/lib/shareTrip.ts`, `app/share/[shareId].tsx`, `apps/corporate-web/wayfare/share/index.html`, share-link migrations | private ↔ link/public; link created → shared → disabled/unavailable | Keep private default and server link authorization. No publication is implied by exporting a file. |
| W14 Journal entry capture | `app/entry/[id].tsx`, `src/features/trip/JournalTab.tsx` | new/edit → saving → saved/error; delete → pending tombstone | Preserve offline saves. Attachments and entry save are separate effects requiring recovery on partial failure. Keep. |
| W15 Photo picking / viewing / removal | `src/features/trip/photoPicker.ts`, `src/components/EntryMediaStrip.tsx`, `src/ui/PhotoGrid.tsx` | permission → pick/cancel → persist → attach; viewer closed/open; remove → pending sync | Keep local durable file before metadata. Device/storage failure tests remain required. |
| W16 Voice recording / playback | `src/lib/voiceNote.ts`, `src/components/EntryVoiceNotes.tsx` | idle → requesting permission → preparing → recording → stopping → saved / error / cancelled; playback paused/playing/ended | Audio recorder lifecycle is native; leave APIs unchanged. One recorder at a time, cancelled cleanly (`recordingLifecycle.ts`). See "A voice note and the screen". |
| W17 Route recording | `src/lib/positionTask.ts`, `src/lib/locationTask.ts`, `src/lib/locationState.ts`, `src/features/trip/RouteTab.tsx` | stopped → permission → starting → recording → stopping; battery ↔ precise; OS-stopped → stale marker cleared | Persisted intent and actual OS task state differ. On app open, a persisted route/live intent restarts the OS service (`resumeLocationOnLaunch`); if it cannot start, the route intent is cleared. Ended by Android off the screen, the app is started again without a screen for the next position, and `positionTask.ts` takes it in. Device checks cover close-and-reopen and both ends. |
| W18 Shared location service | `src/lib/locationTask.ts` | off / trip-only / live-only / trip-and-live | One OS service serves two purposes; stopping one must preserve the other. Stopping both (sign-out, delete, wipe) clears both intents first and changes the service once (`stopAllLocation`): a start immediately followed by a stop left the Android foreground service running. A live link that runs out moves live-only → off and trip-and-live → trip-only by itself (`settleLocation`). |
| W19 Live link lifecycle | `src/lib/liveShare.ts`, `src/lib/locationState.ts`, `app/live/[id].tsx`, `apps/corporate-web/wayfare/live/index.html` | creating → active → expired/ended; location → throttled push → updated / retry | Follow-up: revoke acknowledgement and account binding; local clearing must not imply remote revocation succeeded. Keep expiration safeguards. |
| W20 Route export | `src/lib/geoExport.ts`, `src/features/trip/RouteTab.tsx` | building → file written → native share / fallback → complete/cancel/error | Export is not automatic publishing. Keep. |
| W21 Budget / currency / splits | `src/features/trip/BudgetTab.tsx`, `src/lib/currency.ts`, `src/lib/split.ts`, `app/tools/currency.tsx` | editing → local saved; rates cached → fetching → fresh / stale/error; debt derived → settlement suggestion | Keep deterministic money arithmetic and explicit missing rates. Independent inputs do not need machines. |
| W22 Packing / itinerary | `src/features/trip/PackingTab.tsx`, `src/features/trip/PlanTab.tsx`, `src/lib/localDb.ts` | unchecked ↔ packed; draft → saved/reordered/deleted → pending sync | Preserve item IDs and offline mutation behavior. Keep. |
| W23 Crew invitation / membership | `src/features/trip/CrewTab.tsx`, `src/features/trip/TripCrew.tsx`, `app/invite/[token].tsx`, `app/join/[code].tsx`, connect migration | invite unknown → validated → joined / rejected; member → left/removed | **On hold this version** (`CREW_ENABLED` off in `src/lib/features.ts`): no Crew tab or cover button, no companions box, no split / Settle up, invite links blocked by the route guard. Server checks stay authoritative. Keep. |
| W24 Social feed pagination | `src/social/useFeed.ts`, `src/social/feed.ts`, `app/(tabs)/discover.tsx` | initial → refreshing → ready/empty/error → loading-more → exhausted; definition change → reset | Follow-up: generation guard must cover errors/finally and disabled feeds, not just success. Keep optimistic edits and pagination behavior pending focused tests. |
| W25 Social posting / likes / comments | `app/post/new.tsx`, `app/post/[id].tsx`, `src/components/PostCard.tsx`, social migration | composing → uploading → publishing → visible/error; liked ↔ unliked; comment draft → posted/deleted | Server counters/authorization canonical; posting visibility explicit. Keep. |
| W26 Follows / profile / blocking | `src/components/FollowButton.tsx`, `src/social/profiles.ts`, `src/social/moderation.ts`, `app/blocked.tsx` | not-following ↔ following; unblocked ↔ blocked | Optimistic UI must rollback failures; profile discoverability and message permission are separate rules. Keep. |
| W27 Inbox / notification aggregation | `src/context/InboxContext.tsx`, `src/social/notifications.ts`, `src/social/chat.ts` | disconnected → subscribed/poll-refresh → snapshot; unread → read; conversation active/inactive | Follow-up: account-generation protection and reactive active-conversation state for badge counts. Keep native badge behavior. |
| W28 Conversation membership / rooms | `src/social/chat.ts`, `src/features/connect/RoomsSection.tsx`, connect migration | absent → joined → member/admin/owner → left/removed; muted ↔ unmuted | RLS/RPC controls read/write/role transitions; never infer membership from navigation. Keep. |
| W29 Chat history / realtime | `app/chat/[id].tsx`, `src/social/chat.ts` | opening → ready/error; live subscribed/reconnecting; older-page loading → merged/exhausted | Preserve history order and message IDs. Follow-up: route/account scoped async effects and paging races. |
| W30 Message send / retry / attachments | `app/chat/[id].tsx`, `src/social/types.ts` | draft → optimistic pending → acknowledged / failed → manual retry | pending/failed flags should eventually become a delivery union. Backend idempotency needed before automatic retry; preserve existing manual recovery. |
| W31 Travel board post / capacity | `src/social/board.ts`, `app/board/[id].tsx`, `app/board/new.tsx`, connect migration | draft → open → full / closed | Server acceptance updates capacity transactionally; keep. |
| W32 Board join request | `src/social/board.ts`, connect migration | absent → pending → accepted / declined; pending → cancelled | Preserve RPC actor, capacity and terminal-request guards; accepted request may create/join conversation. Keep. |
| W33 Nearby presence | `src/social/connect.ts`, `src/features/connect/NearbySection.tsx` | invisible → permission granted → visible-until-expiry → hidden/expired | Opt-in, coarsening and expiry stay server enforced. Keep; exact location never substitutes for coarse presence. |
| W34 Trip matching | `src/features/connect/MatchesSection.tsx`, `src/social/connect.ts` | trip selected → pushed → querying → matches/empty/error → contact | Preserve local trip sync before RPC and discoverability/date/status guards. Keep. |
| W35 Place search / tips / votes | `src/ui/PlaceField.tsx`, `src/features/place/TipsSection.tsx`, `app/search.tsx`, `src/social/places.ts` | query → suggestions/results; tip draft → posted; voted ↔ unvoted | Latest query owns displayed data; server owns eligibility/counters. Keep; audit stale query handling. A journey's place: typed text → `readPlace` (a guide, a place of the world list, or neither) → title, currency and type follow it until you touch them, and go back when the text names another; a tapped suggestion writes text that reads back as the same place (`placeText`). |
| W36 Safety contacts / SOS | `src/lib/safety.ts`, `app/safety.tsx` | contacts edited → saved; location acquired → SMS composer → sent/cancelled/unknown | Composer launch is not proof SOS was sent; no background automatic messaging. Keep. **Changed (2 Jan 2027):** the page reads the contacts again when the profile arrives; a reading that began before a contact was added or removed is thrown away and done anew (`changes` in `safety.tsx`), so a new contact can't vanish from the screen. |
| W37 Check-in scheduling | `src/lib/safety.ts` | off → reminders scheduled → due → overdue → checked-in/cancelled | This is a local reminder, not an emergency monitoring service. **Changed (Dec 2026):** one start or cancel at a time, so two quick taps leave one check-in and none that rings after you checked in; a timer that can't be set in full takes its first reminder back (`src/lib/__tests__/check-in.test.ts`). |
| W38 Notification permission / registration | `src/lib/notifications.ts`, `src/lib/webPush.web.ts`, `src/lib/openedNotification.ts`, `supabase/functions/push/index.ts`, `supabase/functions/announce/index.ts` | unset → granted/denied → enabled/disabled; registered token → forgotten; tapped → its page opened → used | News from Wayfare: see "The owner's own notifications". Native permission, preference and server token are distinct states. A tapped notification opens its page once, after the start page has sent the person on (it would replace a page opened at the same moment). Keep; device/account-switch testing remains. |
| W39 Account deletion / local wipe | `app/settings.tsx`, `src/context/AuthContext.tsx`, `src/social/profiles.ts`, `src/lib/localDb.ts` | confirm → deleting cloud → wiping device → signed-out; any failure → partial recovery | Never represent partial deletion as complete; follow-up: coordinate running sync/recording and all cleanup effects. |
| W40 Theme / toast / tabs / dialogs | `src/context/ThemeContext.tsx`, `src/context/ToastContext.tsx`, app and ui components in source index | system/light/dark; notice visible → timer dismissed; modal open/closed; selected tab | Keep independent simple state; no reducer/framework needed. |
| W41 Derived travel stats / badges / wrapped | `src/lib/useTravelStats.ts`, `src/lib/travelStats.ts`, `src/lib/placeToPlace.ts`, `src/lib/badges.ts`, `src/lib/wrapped.ts`, stats migration | loading → local/server-derived stats; traveller → hardcore → legendary; badge earned/unearned | Server-verified distance/altitude remains distinct from client estimates. Keep. |
| W42 Generic resources / weather / share viewers | All source-index candidates, `src/lib/weather.ts` | idle → loading/refreshing → data/empty/error; poll → stale/current/expired | One request lifecycle per resource, scoped to account and resource. Keep; explicit state only when coupling requires it. |
| W43 Release gates | `apps/wayfare-mobile/eas.json`, `.github/workflows/wayfare-tests.yml`, store docs | source checks → bundles → signed builds → device acceptance → release | Preserve build/store gates. No migration/deployment/publication performed. |
| W44 Everyday journal / On this day | `src/lib/everyday.ts`, `src/lib/everydayMemories.ts`, `app/journal.tsx`, `app/(tabs)/index.tsx`, `20261120000000_everyday_journal.sql` | absent → creating (single flight, journal lock) → ready; duplicates after sync → lowest id kept, entries moved; today unwritten → written; memories none → shown | Stored as a private trip (`trip_type = 'everyday'`) so sync, media and backup are reused; excluded from journey lists, matching, safety trip lookup, travel trip counts and server `trips_count`. Device test of two-phone duplicate merge remains. |
| W45 Trip Partners (invite, accept, add, leave) | `src/lib/tripPartners.ts`, `src/lib/tripPartnersRules.ts`, `src/lib/partnerFaces.ts`, `src/features/trip/TripPartnersSheet.tsx`, `src/components/PartnerInvites.tsx`, `src/components/PersonBadge.tsx`, `src/lib/sync.ts`, `20261229120000_trip_partners.sql`, `20261229130000_trip_partners_on.sql`, `20261229140000_trip_partners_corrections.sql` | username typed → previewed (ok / none / self / already / invited / later / full / busy) → invited → accepted / declined (quietly, or for good) / ended after 14 days; partner → adding open ↔ paused by owner; completed → open 7 more days → closed; partner → left (moments kept or deleted) / removed (kept or moved to their journal); trip deleted → partners' moments moved to their journals | Owner-only invites, nobody added without accepting. Partners read moments and people, add their own moments (photos and voice notes), change only their own; never the trip row (notes, budget), expenses, plan, route or packing. The trip's title and dates reach the partner's app through `partner_trip_cards`. Moments the owner takes out, or that a removal or deletion would lose, move to the partner's own everyday journal (server); their unsent ones move there on the phone. Initials badges with one colour per person. **Corrected after a full test (29 Dec 2026):** see "Trip Partners: what a full test found" below. |

## Photos and Trip Partners in the browser (30 December 2026)

The owner tried the web version on an iPhone. Tests: flows `photos`, `swipe`, `partners`, `partners-guest`, `days` and `computer` in
`scripts/web-smoke/flows.mjs`.

- **Full-screen photos** (`PhotoViewer`, `ZoomableImage`): fit → swiped to the next or the one before; fit ↔ zoomed (double tap, pinch); zoomed → the finger
  moves the photo and the page stays. In a browser no photo could be swiped: the zoom gestures took every movement. The counter and a clip's start
  waited for an event that browsers don't send; they follow the position now. The close button comes first in the window: the browser
  gives it the focus, which used to land on a clip further on, and Safari went there instead of to the photo that was tapped. A quick drag over a zoomed photo is no tap any more (also on Android).
- **Adding a photo:** where the browser asks "library, camera or files?" itself, its menu opens at once: idle → its menu → (closed: idle) → picked → adding.
  "Adding" starts when something was picked, because a closed menu isn't always reported.
- **Trip Partners** stands in the journey's own ⋯ menu too, not only under Share, and without an account it asks to sign in instead of being absent.

## Trip Partners: what a full test found (29 December 2026)

Two people used it in a browser against the real migrations on a local copy, and the backup ran against a pretend cloud
(`src/lib/__tests__/partner-moments.test.ts`, `supabase/tests/test_zz_trip_partners_again.sql`, flow `partners` in
`scripts/web-smoke/flows.mjs`).

- **Backup first.** A partner's trip lives in the cloud and backup is off until someone says yes. Inviting and accepting ask for it now;
  before, an accepted trip never arrived. Accepting brings the words and people at once and doesn't wait for one's own photos.
- **An open Trip Partners sheet asks the server once.** It asked about 50 times a second: every answer redrew the page, which asked again.
- **The app sends everything as "insert or update".** The database counted a correction as something new: refused while adding is paused, at the
  limits, and for a tenth photo sent twice. Now a row that is already there and one's own is a correction. A moment that was taken out stays out.
- **A moment that changes trip takes its files along** on the phone too (`moveMomentHere`), also clips, which exist nowhere else.
- **Unsent changes of someone who was removed become a moment of their own** in their journal (`moveMyPendingMoments`): the version in the trip can't be
  changed any more, and the backup would have tried for good.
- **Written after adding was closed:** it waits on the phone, the backup says why in plain words, and one tap moves it to one's own journal.
- **People who have left:** their moments stay theirs. The owner can take them out, not change them, and a new phone of the owner fetches them
  (`my_trips_with_left_moments`). When the trip is deleted, they move to their writers' journals.
- **An open trip page shows what a backup brought**, without being opened again.
- A partner sees no money button when changing a moment; notes shortcuts and "Share to Wayfare" leave out trips one can't write in.

## Implemented transition contract

`syncState.ts` is pure except the explicitly named single-flight coordinator. The reducer owns UI phase, errors, successful-backup time, account scope and attempt ID. `SyncContext` owns effects, foreground triggers and pending counts. `syncAll` still owns replication order and RLS-backed I/O. Existing `syncing`, `lastErrors`, `lastSyncAt`, `pending` and methods remain available. Settings and journal no longer claim cloud backup before a successful sync; settings surface partial/error status before a zero pending count.

How a running backup shares the journal with sharing, saving, signing out and removals: see "Photos upload one at a time" (23 December 2026) at the end. This does not coordinate local wipe with writes from the screens, or partition the local database per account. These are separate, high-priority ownership transitions needing database/device integration tests; do not claim them solved by UI scope guards.

## Verification

From repository root: `node scripts/state-index.mjs --check`. In `apps/wayfare-mobile`: `npm run verify`. Existing CI also runs platform bundles and the SQL/RLS/HTTP suites. The new tests cover overlapping calls, account separation, stale results, retry after failure and truthful partial-backup timestamps. Before shipping, test foreground/manual overlap, offline retry, owner conflict, account switching, media failure, GPS mode switches and wipe during sync on isolated devices.

See [source-index.json](source-index.json) for file/line evidence and the companion Ariyoo inventory. Candidate scanning is deliberately broad and cannot prove that every possible runtime state machine has been found. Existing machine names and SQL enums are not blanket transition permissions.

## Deployment hardening (November 2026)

Replication, immediate trip pushes and local wipes now share a serial journal gate: wipe waits for an active sync, and a queued sync waits for wipe. Failures release the gate. Immediate pushes verify the authenticated account. Stale profile results no longer populate another account; feed generations guard error/finally and disabled/unmounted feeds. This does not serialize every journal editor or native recording task; device/account-switch and database integration remain mandatory before release.


## Ownership and live-link follow-up (November 2026)

Account restoration no longer overwrites a newer auth event or stalls permanently on a failed lookup. Guest restoration finishes before routing. Account epochs and effect cancellation reject stale profile/ownership reads, including a switch away and back to the same account. Ownership resolution runs under the journal queue; it never treats a failed read/count as an empty journal. While unresolved, failed, or conflicting, the navigation display is shielded and noninteractive, and automatic sync/community access is paused. The navigator stays mounted for auth routing and its account key resets old screen state (see the sign-in crash note below: readiness is no longer part of the key). Errors offer retry/sign-out; conflict actions have a synchronous duplicate-operation guard and visible failure.

Live-link create/push/end operations have their own serial queue, separate from the journal queue. End waits for an owner-authorized database row acknowledgement before removing local state. Failure preserves retry state. Push acknowledgement checks the current link ID so ended/replaced links are not restored by stale completion. Unit checks cover stale account adoption, storage failure, explicit ownership conflict, failed revocation, replacement races, and push-after-stop. The HTTP suite verifies exact owner revocation acknowledgement, outsider denial, and hidden coordinates on a revoked public viewer.

No SQLite schema or persisted keys changed. This does not stop native recorders or cancel a native location callback already running on another JS context. Device checks for recording, sign-out/wipe and account transitions remain required; do not interpret the display/sync gate as authorization or a complete native-service shutdown protocol.


## Native activity follow-up (November 2026)

The installed Expo 57 `expo-audio` and `expo-location` API declarations/JSDoc were reviewed before these changes (the versioned Expo website returned HTTP 403 in this environment). The microphone now has one owner across screens. Cancellation during permission/preparation invalidates the attempt before `record`; cleanup stops a prepared recorder and resets recording audio mode. A failed native stop retains ownership for retry. Duplicate starts/saves are rejected synchronously. Voice-note persistence holds the journal queue, checks cancellation and verifies the target entry/trip; failed stop/save does not delete a previously existing moment. Journal buttons guard same-tick taps, and unmount cleanup consumes expected release errors.

Location start/stop/refresh transitions now use a separate serial queue for the shared trip/live OS task. Failed trip start restores prior intent/mode. Background track insertion shares the journal queue and checks that its trip still exists. Before sign-out, owner-conflict wipe, account deletion or manual device wipe, `stopDeviceActivity` cancels recording, confirms live-link revocation and stops trip tracking; failures prevent the destructive step and are shown for retry.

The new pure recorder tests cover cancellation while preparing, overlapping starts/saves, cancellation before persistence, preparation failure and native-stop retry. Typechecking and JS bundles do not validate OS permission dialogs, microphone release or separate background JS runtimes. Device acceptance remains mandatory. The SQLite journal is not partitioned by account; do not claim that all native/account transitions are proven isolated from these tests alone.


The revocation HTTP regression exposed that the previous `get_live_share` RPC returned the last precise coordinates even for inactive links. Additive migration `20261116000000_live_share_expiry_privacy.sql` preserves the RPC shape and ended-link state while nulling latitude, longitude and accuracy for expired/revoked links. Apply it to staging and rerun RLS/HTTP checks before production. No live database has been modified here.

Owner-conflict sign-out has a distinct recovery path: cancel the microphone and stop the local OS location task without pretending to revoke an older account's live link. The retained link is explicitly disclosed and remains available for revocation after signing back into its owner account. This avoids trapping the traveller in the wrong account when RLS correctly denies revocation. Normal sign-out/wipe still requires confirmed revocation.

## Test-runner verification

A direct check found file-only success reports with the isolated Node/tsx entrypoint in this environment. `scripts/unit.test.cjs` now explicitly registers every TypeScript unit module through the CJS loader and is executed directly so node:test runs its actual cases. The suite reports 51 individual passing cases, rather than 12 passing files. A negative control confirmed that a failed assertion exits nonzero. Ariyoo mobile likewise executes its CJS test module directly and reports five cases. CI runs these commands unchanged.

## Sign-in crash on Android (November 2026)

Signing in closed the app on Android; reopening showed the account signed in. The root stack was keyed by `account:journalReady`, so one sign-in rebuilt the whole native stack twice in quick succession (session arrives → ownership "checking" → "ready") while `signIn` also called `router.replace('/(tabs)')`. Tearing down react-native-screens' native stack during a navigation is a known Android crash path. Now:

- The stack is keyed by account only. While ownership is unresolved the existing opaque shield covers it; screens that depend on the journal reload when `journalReady` flips.
- `signIn`, `signUp`, `signOut`, owner-conflict sign-out and account deletion no longer navigate. `AuthRouteGuard` (app/_layout.tsx) navigates after the rebuilt stack has committed: signed in on login/register → Journeys; signed out (not guest/offline) on tabs/settings → sign-in. A rebuilt stack also starts at `index`, which redirects by auth state.

Verified in the web preview (sign-in lands on Journeys, no page errors, all regression suites). It still needs a device check on Android, since the crash was native.

## Feature round: story link, admin, passport, UPI, packing nudges, gallery photos, written-out voice notes (November 2026)

- **Trip story link** (`shareTrip.ts`, `get_trip_story`, `apps/corporate-web/wayfare/story`): owner-only, behind a confirm that says what is shared. `visibility = 'link'` + `share_id`, pushed immediately. The story RPC returns moments, moods, typed place names and photo paths only (no money, GPS, route, companions; never the everyday journal). Visitors get photos only as short-lived signed links from the `story-photos` edge function, for that story and only while the link is on; voice notes never. Stopping clears it at the next push.
- **Admin console** (`apps/corporate-web/wayfare/admin`, ariyoo.app/wayfare/admin/, `admin_*` RPCs; the old address forwards): sign-in with a normal account, by Google or password; every RPC checks `is_admin()` (rows in `admin_users`, added by hand). Suspend sets `auth.users.banned_until` (not for admins or yourself). Announcements: one active row; `current_announcement()` is public; the app caches the last one for offline and remembers a dismissed id per phone.
- **Packing nudges** (`packingReminders.ts`): re-planned from Journeys (≤ every 10 min) by cancelling all `wayfare-pack-*` and scheduling DATE triggers for upcoming trips within 30 days. Never prompts for permission (only the Settings switch does).
- **Gallery photos** (`galleryPhotos.ts`): permission asked on tap only; photos found by creation time inside the trip window; added ones remembered per trip; "Not now" snoozes until newer photos exist. Import writes one moment per day and copies photos like camera photos.
- **Written-out voice notes** (`voiceTranscribe.ts`, beta, off by default): a separate recorder (speech recognition with `recordingOptions.persist`) used only when switched on and supported; the expo-audio recorder lifecycle is untouched. Stop waits for `end` (8 s cap) and needs the persisted `.wav` URI, else it errors and nothing is attached. Words go into the moment body as `🎙` lines. Needs an Android 13+/iOS device check.

## Library round: keyboard, sheets, animations, maps, iOS wording (November 2026)

- **Keyboard** (`react-native-keyboard-controller` 1.21.9, `KeyboardProvider` at the root): `Screen` scrolls with `KeyboardAwareScrollView` (the focused box, or the cursor of a long note, stays 24 px above the keyboard on both platforms), replacing the hand-made Android listener/poll. The diary uses the library's `KeyboardAvoidingView`; while the keyboard is up the page reaches down to it instead of keeping room for the hidden tab bar.
- **Sheets** (`@gorhom/bottom-sheet` 5.2.14, `GestureHandlerRootView` + `BottomSheetModalProvider` inside the theme/toast providers): `src/ui/Sheet.tsx` (dynamic height, backdrop tap / swipe / Android back closes, `SheetTextInput` keeps typing above the keyboard). Used for moment options, the composer's place and money, and UPI pay/request (amount, UPI ID, "Open UPI app", then "mark as paid"). Opening a sheet changes no data; every action inside it goes through the same functions as before.
- **Animations** (`lottie-react-native` ~7.3.8): our own files from `scripts/make-animations.py` (no third-party artwork). Confetti after "Complete & see recap" and when a badge reaches a new level (levels seen are stored per phone; the first look only records them). Passport stamps first seen land with a drop and an ink splash tinted to the stamp. A looping globe on the Journeys and Passport empty pages. Skipped under reduced motion; `Lottie.web.tsx` keeps the browser preview still.
- **Maps** (`@maplibre/maplibre-react-native` 11.5.1 with OpenFreeMap's free OpenStreetMap tiles, no key): `TripMap` on the Route tab (route line, start/latest, moments with a location) and the live-location page. If the map can't load (offline before any tiles were cached) the Route tab falls back to the drawn route. `react-native-maps` and the Google Maps key/config are removed. `TripMap.web.tsx` keeps the preview's drawn route.
- **iOS wording**: every permission string now matches what the app does (no posts, chats or nearby travellers); the plugins and `infoPlist` carry the same text so plugin order can't change it.

Checked here: typecheck, 169 unit tests, the three browser suites (79/79), the 36-screen demo walk, the small-phone guest walk, sheets in light/dark, the passport landing, the animation files rendered frame by frame, and a local `expo prebuild` (Info.plist strings, MapLibre pods). Not checkable here, needs a phone: map tiles and gestures, Lottie playback, keyboard behaviour in sheets and the diary, Android back closing a sheet.

## Feedback round: app lock, home, trip journal, Plan / Pack (November 2026)

- **App lock crash after a photo**: the lock used to replace the whole app with its page, which unmounted the open screen; a photo coming back from the camera then resolved into a screen that no longer existed. The lock is now an opaque cover (in a Paper portal, so it also covers open dialogs) and the app stays mounted underneath, untouchable while locked. Leaving the app covers it; coming back asks again only after 30 s away, and never when Wayfare itself opened the camera, photo picker or photo permission (`holdLock` in `lockHold.ts`).
- **Home**: the full list stays hidden until "All trips" is tapped or the tiles are swiped up; "Top" closes it again. The year pill sits at the right edge. Every tile has a count (`tileCount`): days to go / Today, Day n of m / Now, n-day trip, or a plain word without dates.
- **Trip journal**: all moments before the trip are one "Pre-trip" day (after it, one "After trip"); the day pills share a row with the grid/order buttons (the moments count line is gone); swiping the moments sideways turns to the next/previous day (`swipeDay`), with the pill scrolled into view; day headings are quiet text and hidden when one day is picked. Moments are open pages (no box), photos full width, 17 pt text; tapping a long moment anywhere opens or folds it.
- **Journey page, top and days** (31 December, the founder's choice from a mockup; the same day changed from "arrow on the photo" to "closer", because the cover got too
  tall). The page has no title bar of the phone's own: `trip/[id]` sets `headerShown: false` once in `_layout.tsx` and never switches it (a title bar changed while its
  page goes ends the app on Android). `TripTopBar` is always there: the arrow, `COVER_GAP` above the cover, and the journey's name once it has left the cover
  (`nameInBar`), so there is always one arrow and one name. The cover is 210 high with a photo, as before, and grows only with its words; they stand at the bottom on a
  shade of their own, and the name begins under the round menu button, so they can't meet, however long the name is. The bar in the page's colour keeps the
  phone's clock readable. Without a budget the cover has one line ("₹7,310 spent · Add a budget"), no empty bar. The days stand in the order of the moments
  (`pillsInOrder`: newest first → Today, Day 7 … Pre-trip), days to come are left out until they have a moment, and swiping sideways follows that order. A picked day
  that leaves the row (its last moment deleted or moved) → all days. A heading per date says how many moments it has, also those not loaded yet.
- **Plan and Pack** are separate tabs again. Plan: progress strip, a timeline per day (today highlighted, plans sorted by time), tap a plan to edit or remove it in a sheet with quick times. Pack: progress card with the checklist switch, big round ticks, packed items fold into "Packed", the add box under the list, new checklist in a sheet. Packing reminders open the Pack tab.
- **Diary**: the streak / "swipe for other days" line shows for a few seconds or until you swipe.
- **Add expense / budget**: sheets that open with the amount focused and rise with the keyboard.

## Release-readiness round (November 2026)

- **Gallery by date off for the first Play release** (`GALLERY_BY_DATE_ENABLED = false` in `galleryPhotos.ts`): it needs `READ_MEDIA_IMAGES`, which Play allows only when broad photo access is core to the app. The expo-media-library plugin is removed from `app.config.ts` and every `READ_MEDIA_*` / storage permission is blocked; photos come from the system picker, which needs none. The code and tests stay for a later release.
- **Sign-up asks "I am 18 or older"** (required to create an account); under-18s would need verifiable parental consent under the DPDP Act. Guest journaling (no account, nothing leaves the phone) is unchanged.
- **Home tiles on short phones**: the minimum tile height dropped to 96 px and tiles under 132 px become compact (title and count only), so the three tiles clear the tab bar on 360×640 screens.
- **Public pages rewritten for this release**: privacy policy (DPDP Data Fiduciary, rights, Grievance Officer, data in Mumbai, current providers including OpenFreeMap and speech recognition, story links with photos), terms (IT Rules 2021 prohibited content list, grievance timelines), account deletion page; Play Data safety answers and reviewer notes updated (`store/`).

## Pre-launch review fixes (November 2026)

- **Story link** (`shareTrip.ts`, `storyLink.ts`): sharing reuses the live link only while `visibility = 'link'`; a stopped link is never revived (sharing again mints a new id). Publishing syncs first and checks `get_trip_story`; if the story isn't readable it reverts and says so. Stopping reports `stopped` only when the push succeeded and the public reader returns nothing, otherwise `pending` ("still opens until you're online"). The older reader `get_shared_trip` was removed (1 Dec); old links open the story page, and the app's `share/[shareId]` screen reads `get_trip_story`. Admins can turn a reported link off with `admin_disable_story` (admin console → Reports); the page has "Report this page".
- **App lock** (`AppLockContext.tsx`): unlocking needs the phone to confirm it's you (fingerprint, face, or the phone's PIN / pattern via `disableDeviceFallback: false`). If the phone has no screen lock at all (`getEnrolledLevelAsync() === NONE`), the journal stays locked with "Open phone settings" and "Try again"; it never opens without a check.
- **Account deletion** (`profiles.ts`): every file in entry-media, avatars and post-media is listed page by page, removed, and listed again (two attempts); only when nothing is left does `delete_my_account` run. A leftover file stops deletion with "Account not deleted yet".
- **SOS** (`sosMessage.ts`, `safety.tsx`): a fix older than 2 minutes is labelled "Last known location, from X ago"; the current fix waits at most 8 s before falling back to the last known one. While it looks (longer if the question about the location stands unanswered) the red card says so, and a tap on it writes the text at once without waiting (`sendNow`). One message at a time, also with several taps.
- **Settle up** (`split.ts → expenseForViewer`): a crew member's "me" means that author, and the viewer's own names map to "me", so balances are the same on every phone.
- **Sync**: removals of entries, expenses, plans and media wait until the crew list is known (`complete` in `mayReconcile`). When an editor becomes a viewer with changes waiting, the words are copied first (`unsavedChangesStore.ts`) and the journey shows "couldn't be saved" with **Copy my words**; then the changes are dropped.
- **Diary save** (`journal.tsx`): saves for one page run in order; a page stays unsaved until its write succeeds, a failure toasts once and retries every 3 s, and reopening never replaces unsaved words.
- **Usage consent** (`UsageConsentSheet.tsx`, `telemetry.ts`): the choice is `on`, `off` or unanswered (`consentFromStored`); unanswered sends nothing. Asked once on a real phone from the tabs layout (closing counts as No); Settings changes it. A batch refused with "rate limit" is dropped, not retried.
- **Ingest limits** (`20261202090000_app_ingest_limits.sql`): insert triggers cap usage events, crash reports and feedback per install per hour and for everyone per day; `prune_app_events()` runs nightly via pg_cron where available. Phone-check accounts are confirmed only for addresses the device-check script approved with `CI_SIGNUP_SECRET` (`20261202091000_ci_signup_approvals.sql`).
- **Diary photos and day mood** (`journal.tsx`, `diaryBlocks.ts`): a photo is a line of its own in the page text (`[[photo:<media id>]]`; `stripRich` hides it everywhere else). The page is text boxes with photos between them; a new photo goes on the line after the cursor (no cursor yet: the end), the cursor moves under it, and ↑/↓/× move it a line or remove it (media deleted first, then the line). Photos from before keep showing under the writing. The smiley under the page sets the entry's `mood`, saved on the page's save chain; a page holding only a mood is kept. The mood calendar shows the diary mood as the day's mood, else the first moment mood.
- **Live location start** (`locationTask.ts`): if location updates won't start after the link is created, the link is ended at once and the error says so.
- **The share window** (`safety.tsx`, `src/web/shareSheet.ts`): creating → active ends before the share window opens, so "Stop sharing" never waits for it. In a browser a share window counts as gone when it answers, when the page is touched, or when somebody comes back to the page: an iPhone's sometimes never answers, and every button that waited for it kept loading (seen on 1 January 2027). If the browser then refuses another window, or has none, the words can be copied; `Share.share` has this everywhere in the web app (`start.ts`).
- **Location after reopening** (`locationLifecycle.ts`, `LocationResume` in `app/_layout.tsx`): route recording or a live link that was on when the app was stopped completely starts the location service again on open (ended only to free memory, it comes back by itself: "A start without any screen"); if it can't (permission taken away) the route stops saying "Recording" and a toast says so. With only a live link on, the toast says that the link isn't updated any more.
- **The exact location for a route** (`whyNotLocation` in `locationLifecycle.ts`): Android's question for the location also offers "Approximate", a kilometre or two off (iPhones have the same). A route leaves out every position that is more than 75 m off, so until 27 December 2026 it said "Recording" and stayed empty. Now it doesn't start, and the page says why and what to do: start again and choose the precise location (Android asks once more), or turn it on in the phone's settings. A route that was recording when the location was changed to approximate stops when the app is opened, with the toast. A live link works with an approximate location: its page draws how exact it is. An SOS text says it too ("±2000 m"). Checks: `location-lifecycle.test.ts`, `route-permission.test.ts` (the app's own start on a stand-in phone); on the emulator `CHECKS=permission`, which also answers "Only this time", puts the phone away, and takes the permission back while a route records (all right on [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52158807234) and [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52162905311)). Maestro's `launchApp` allows an app everything, so no other phone check ever sees one of Android's questions.
- **A voice note and the screen** (`useScreenOn.ts`, `useLeftWhileRecording.ts`): the phone lets Wayfare listen only while it is on the screen; the audio library pauses the recorder the moment the app leaves it (recording on would need a foreground service of its own, so a store build). Until 27 December 2026 the screen went dark by itself while somebody spoke, after half a minute on most phones, and the voice note had a hole: the pill still said "Recording". Measured on Android 16 with a screen that goes dark after 15 seconds: of 95 seconds, 28 were kept ([run](https://github.com/prasadamal/ariyoo-clone/actions/runs/52141825548)). Left for another app, all of it was gone if Android ended Wayfare meanwhile, because a recording that was never stopped can't be played. Now the screen stays on while a voice note records, and while one can be heard playing (one that never loads doesn't keep it on). Left all the same (a call, another app, the power button), the recording stops at once and waits in the moment box, which is written to the phone at once too: off the screen Android runs no timer. Back in the app a message says so. Checks: `voice-note-left.test.ts`; on the emulator `CHECKS=long-voice` (75 seconds without a touch, the length read from the file; the note played, with the screen dark again after its end; then the app left and ended while recording) and `CHECKS=first-time` (Android's questions for the microphone, the camera and notifications, each answered with a no and a yes; the microphone is off after stopping and after leaving). Before, 30 of 99 seconds were kept on [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52143149527) and 28 of 95 on [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52141825548); now 92 of 96 ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52163289966)) and 94 of 98 ([Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52159036290)).
- **Messages at the bottom** (`readingTime.ts`): 3.5 seconds, 7 with a button, and longer for a long text (1.5 seconds plus 60 ms a letter). "Route recording stopped…" was gone before most people could have read it.
- **Very large text** (Android goes up to 200 %): words to read grow with the phone's setting; words that belong to a picture of a fixed size don't (`PictureText.tsx`: the introduction's three pictures, the story picture, the link card). They ran out of the picture or were cut off on what people shared. The introduction measures the room its words leave: with large text the picture gets smaller, then goes, and the page scrolls. Buttons have a least height instead of a fixed one, so their words are never cut. Where names stand in narrow columns, or are a heading already, they stop growing at the size that still fits (the row under the moment box, the three numbers of a route, a new journey's title). Checks: `welcome-large-text.test.ts`, `recap-rules.test.ts`, `small-screens.test.ts`; on the emulator `CHECKS=large-text`, a 360 x 800 phone with 200 % text, whose pictures are there to be looked at (every step right on [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52198949968)). Left as it is: "Change" beside the date in Edit moment runs off the edge there; the whole line is the button.
- **Stopping all location** (`stopAllLocationUpdates`, used by sign-out, delete account and the ownership wipe): the live link is ended and the route cleared before the service is changed once, so no location notification is left running after "Account deleted".
- **Remove journals from this phone** (`wipeDevice.ts`) also clears emergency contacts, the SOS name, any check-in, saved UPI IDs, packing reminders and unsaved copies.
- **Usage counts** are stored without the account (`app_events.user_id` stays null); Settings says "linked to a random ID for this install, not your account".
- **Sign-up**: a guest's sign-in / sign-up screens say the phone's journeys will be backed up to the account. Late username-check answers for an older name are ignored. Email verification is one switch away: `SIGNUP_VERIFY_EMAIL=on` on the signup function (after custom SMTP) makes every app version use Supabase's emailed confirmation.
- **Copy**: the UPI sheet says what the UPI app receives; Safety says SOS and calls need mobile signal (not internet) and Wayfare never alerts anyone for you. Legal pages follow the IT Rules 2026 timelines (2 h intimate images / impersonation, 36 h other unlawful content, resolve in 7 days).

## Feedback round: home, Plan keyboard, moment tiles (November 2026)

- **Home**: the page doesn't scroll. The three tiles share the room left under the greeting, measured on the tiles' own box (the earlier whole-list measurement came out short on a phone and gave compact tiles with the list showing). Tiles under 110 px are compact; 110–160 px keep the details line with tighter spacing. All trips is a pull-up panel (`@gorhom/bottom-sheet`, closed by default): tap "All trips", or swipe up firmly on the tiles (past 110 px, or 40 px fast). The tiles follow the finger with resistance and spring back; a tile under the finger doesn't open after a swipe. Drag the panel down, tap ⌄ or press back to close it. A firm pull down reloads. A journey without dates shows no count and no divider on its tile.
- **Sheets and the keyboard** (`Sheet.tsx`): the sheet lifts itself above the keyboard (`android_keyboardInputMode="adjustPan"`). Android doesn't shrink the screen here (edge-to-edge, and the keyboard controller owns the window insets), so with `adjustResize` the sheet waited for a resize that never came and the keyboard covered Plan's add/edit sheet and the other sheets.
- **Moments as refined tiles** (`MomentTile.tsx`, replacing `MomentCard`; the founder picked this from ten options): a soft card (shadow in light, a hairline border in dark) with the time and a mood chip in the mood's colour on top and ⋯ for options. Photos run the full width of the tile with their own rounded corners: one at 4:3, two side by side, three or more as a mosaic with "+N"; tap opens the photo full screen. Below: the words (short words without photos set big; long ones fold after 4 lines and open on a tap), voice notes, and place, short weather (`shortWeather`: an icon and "29°") and money. Long-press also opens Edit / Add photos / Remove photo / Delete (and as an accessibility action); long-pressing one photo of several offers "Remove this photo" for that photo (the ⋯ menu says to long-press the one to remove). Moments show only their time: the day and date are in a soft lavender pill above them (`DayPill`, shaped like the moments pill on the trip cover: the Wayfare mark, then "Day 2 · Mon 23 Nov"); Pre-trip / After trip, which span several dates, get a pill wherever the date changes ("Pre-trip · Fri 20 Nov"); with one day picked in the day strip, a single-date day shows no pill.

## Security round 1 and feedback round: pins, guests, composer, validation (November 2026)

- **Server lockdown** (`20261128090000_security_round1.sql`, audit of 27 Nov): `entry_media.storage_path` must sit in its author's folder (check constraint; the member and story file policies also require it), so a row can no longer point at someone else's photo. `trips_owner_controls_sharing` keeps `visibility`, `share_id`, `open_to_meet` and `trip_type` as they were unless the owner (or the server) changes them; a site admin may only switch a story off. Profiles are readable for yourself and people you share a journey with (`shares_trip_with`); the app's username lookup and member number use `find_traveller` and `my_member_number`. The hidden social, chat, nearby and matching RPCs are revoked and their tables refuse inserts/updates (restrictive `social_off_*` policies, dropped at launch); `post-media` is private. `test_zz_security_round1.sql` re-runs the audit's attacks.
- **Pins** (`pins.ts`, per account on this phone, cleared by "Remove journals from this phone"): long-press a tile or card, or use the journey menu. A pinned journey leads its group's Home tile (`featuredTrips(…, pins)`) and the All trips / group lists (`pinnedFirst`). Several journeys on the road now open their list like the other groups.
- **Home swipe**: the tiles follow the finger on the UI thread (Reanimated shared value; `runOnJS` only to open the panel or reload); the panel uses an overshoot-clamped spring. Covers remount (`imageKey`) when Journeys regains focus or the panel closes, because Android could leave a tile's cover black after the list reused its bitmap.
- **Trip page**: the moments pill opens the journal as a list, the photos pill as the grid (`viewRequest`). Order: newest first while the journey is coming up or going on, oldest first once it is over (`opensNewestFirst` in `lib/tripList.ts`); the order someone chooses in a journey stays in that journey, on this phone, also after it ends (`lib/momentOrder.ts`, 2 January 2027; removed with the journals) (the diary keeps its order); with newest first, paging past 30 days keeps the newest days. The ⋯ menu has one Share… item that opens a sheet: Make / Send the trip link (read-only, owner, confirm first), Recap picture (9:16 story image, no money; can carry the trip link as its caption, copied too for Instagram's Link sticker) and Turn off the trip link. Add to calendar shows only for journeys still to come.
- **Guests keep the diary**: journeys need an account (`useCanStartJourney`; offline-journal builds excepted). "Start a journey", the + and `/trip/new` lead a guest to sign-up with a notice; "Just journal for now" lands on Journal.
- **Composer**: a spinner tile while the picker hands photos over, a ring on each thumbnail until it draws and, while saving, until that photo is stored; Save is ignored while photos are still coming or a save is running (ref checked before any await). The moment takes its earliest photo's time from EXIF (`photoTime.ts`; × uses now). Camera and money buttons stay plain (their items show in the tray). Tapping anywhere on the recording pill stops it. Up to 10 photos and 5 voice notes a moment, recordings stop themselves at 8 minutes (kept), 5,000 characters of text. Written-out voice notes (beta) and `expo-speech-recognition` are removed; transcripts already saved stay in the moments' words.
- **Sheets and the keyboard**: a sheet opened while the keyboard is up (₹ or the pin tapped mid-sentence) puts the keyboard away first and presents after it closes, so the sheet sees the keyboard appear and rises with it.
- **One route at a time**: recording a route while another journey records asks first ("Its route so far is kept").
- **Photos**: one viewer everywhere (`ZoomableImage`): double-tap zooms in where you tapped (again to fit), pinch zooms up to 5×, drag moves a zoomed photo; paging pauses while zoomed; a counter shows n / total.
- **Pack**: Short trip, Long trip and one list of your own (+ beside the lists, delete in the menu), names up to 24 letters with reasons shown; items up to 60. Older phones: the empty "Custom" placeholder is dropped and several own lists merge into the first (no item lost).
- **Validation**: amounts (`amountProblem`: digits, 2 decimals, above 0, at most 9,99,99,999) on budget, expenses and moment money; place 80 and companions 200 characters.
- **Usage counts** come only from real phones: emulators (`expo-device` `isDevice === false`) and the browser preview send nothing.
- **Device checks** sign up a throwaway account made for each run (`ci-<time>@example.com`, password generated on the runner, never stored), run the journey flows signed in, delete the account through Settings at the end, then check that a guest's "Start a journey" leads to sign-up.

## Usernames, open-ended journeys, video clips and Android phone features (November 2026)

- **Username kept as chosen** (`20261128100000_username_keeps_dots.sql`, `register.tsx`): `generate_username` keeps dots, so a free "amal.p" is saved as "amal.p" (it used to become "amalp"); a taken one still gets a short suffix. The username box only changes while you're typing in it; autofill (the phone filling your email) can't overwrite it (`autoComplete="off"`, `importantForAutofill="no"`).
- **Open-ended journeys** (`DateRangeField`, `tripPhase`): "No end date yet" keeps only the start. Such a journey is on the road from its start day until you end it ("Day 9 · on the road" on the tile, "From 20 Nov 2026 · no end date"); "End journey (back home)" in the menu sets the last day to today.
- **Dates follow what is in the journey** (founder, 2 January 2027; rules `lib/tripDatesRules.ts`, storage `lib/tripDates.ts`): nothing in it → no dates, "Planning". First moment, photo or recorded route → dates set from its days; more → they move along; last thing today or yesterday → end stays open (on the road), and two days without news → closed on opening the trip or the Journeys list (not while its route is recorded). Moment deleted or put on another day → dates fit again, none left → Planning. Every change made while adding is said, with Undo; after Undo that journey's dates are left alone until changed in Edit. Dates chosen by hand stay: all first things from other days → dates move (Undo); only some → "Move" is offered once; a journey still to come is never moved unasked, and things from the week before it are Pre-trip. Further than 30 days from the rest, or in the future → asked / ignored. Pictures that don't say when they were taken, without a time set by hand, set no dates. Not for the everyday journal, Collections, or people who may not edit the trip. Where dates came from is noted per device (`wayfare_trip_dates_<id>`, wiped with the journals); the dates themselves sync as before, no schema change. Adding is never undone or held up by it: a failure there leaves the dates as they are. Tests: `trip-dates.test.ts`, browser flow `dates`. **On the page** (`showAdded` in `JournalTab`): a saved moment's dates are set first, then the page gets them, then the list is read, so the moment stands under its own day at once (drawn under Pre-trip first, its tile was made anew and a menu just opened on it closed); only the list asked for last is shown; the photo button is free as soon as the moment's photos are in. "This journey is over" is said when the trip page is opened or come back to, never while something is being added. Checks: the `dates`, `limits` and `photos` browser flows.
- **Dragging closes the keyboard, in a browser only with a finger** (`lib/dragClosesKeyboard.ts`, used by `Screen`): react-native-web takes every scroll for a drag, also the browser's own small one that brings the box into view, so what was typed next went nowhere (seen in Firefox, 2 January 2027). Phones keep "on-drag".
- **Video clips, on this phone only** (`video.ts`, `videoRules.ts`, `MediaThumb`, `VideoClip`): the moment box offers "Record a clip" and the library picker allows clips; up to 60 s, 150 MB and 3 clips a moment (others are refused with the reason). Clips are saved with `sync_status = 'local'`, which push, pull and reconcile never touch, so they are never uploaded and survive syncs; a still frame is saved beside each clip for its tile (play badge). The viewer plays clips (`expo-video`). Covers, posts and photo counts leave clips out; removing a clip deletes it for good (no cloud copy). "Remove journals from this phone" deletes the `video` folder.
- **Share into Wayfare** (Android, `expo-share-intent`, `shared.tsx`): text, links, photos and clips from any app open "Save to Wayfare": pick the journey (on the road first, then coming up, finished, the diary last), then **Moment** (saved, then back to the app you came from) or **Note** (added to the journey's notes, which open). Notes are for the owner and admins; clips stay on the phone. The library copies every shared file into one folder under the name it came with, so of two photos called `image.jpg` one was lost, and a name with %, # or ? made an address that opens nothing: such files are read again from the app that shares them, each into a file of its own (`sharedFiles.ts`, `originalsToReadAgain`), before they are shown and saved.
- **Notes card** (`TripNotes`, top of Pack): replaced by the Notes tab (December 2026, below).
- **App-icon shortcuts** (`expo-quick-actions`): New moment, Start a journey, Record a voice note, Trip notes. They and the widgets open `wayfare://quick/<action>` (`quickActions.ts`): the journey you're on, ready to type (`start=compose`) or recording (`start=record`); with none on the road a moment goes to the diary; guests starting a journey go to sign-up. Each tap counts once (see "A tap counts once").
- **Home-screen widgets** (`react-native-android-widget`, `src/widgets`): *Wayfare journey* (2×2: the journey you're on, else the countdown to the next) and *Wayfare quick actions* (4×2, stretches to 4×4: Add moment, Moments, Notes, Record). Adding or long-press → reconfiguring asks which journey to show ("The journey I'm on" follows along). They read a small copy of the journeys' titles and dates (`widget-snapshot.json`) refreshed by Journeys; signing out or removing journals empties it.
- **Calendar**: "Add to calendar" opens the calendar app with the journey as an all-day event (no calendar permission; calendar permissions are blocked). The contacts picker was removed (29 Nov) with its permission: companions are typed, and `READ_CONTACTS`/`WRITE_CONTACTS` are blocked.
- **Picked designs** (founder, 28 Nov): *New journey* is "cover first" (`TripForm layout="cover"`): the cover (your photo, else the type's picture) on top with the title typed onto it, × and Add/Change cover on the photo, then Going to, From / To (`DateRangeField split`, "Open" with no end), No end date yet, type chips, and companions / currency / budget behind "More"; the button says Create journey. Edit keeps the plain form. *Sign up* and *Sign in* are "Google first": the Wayfare mark, a big Continue with Google, then email. Sign-up says "Free. Your diary comes with you, backed up."; the username is suggested from your name (`suggestUsername`) until you change it yourself ("· change" opens the field), and once changed it is never replaced. Google's 18+ / terms confirmation is the line under its button.
- **Continue with Google** (`googleSignIn.ts`, `auth-callback.tsx`): Supabase OAuth in a browser sheet (`expo-web-browser`), back to `wayfare://auth-callback` (web: `/auth-callback`), then `setSession` / `exchangeCodeForSession`; AuthRouteGuard moves on to Journeys. If the server's Google provider is off (`/auth/v1/settings` → `external.google`), the button says Google isn't switched on yet. First-time Google accounts get a username from the email (`handle_new_user`).
- **Quiet back-up while the app is open** (`SyncContext`, `shouldAutoSync`): a check every 30 s starts a sync when the app is in front, nothing is syncing, something is waiting (`countPendingSync`) and the last automatic sync was at least 60 s ago, so a new journey or moment is backed up within about a minute (before, only on sign-in, coming back to the app, pull-to-refresh or Sync now). After an automatic sync that fails or leaves errors the wait doubles (2, 4, 8, then 10 minutes at most, `nextAutoSyncGap`), so a row the server keeps refusing can't trigger a full download every minute; a clean sync resets it to a minute.
- **Voice-note shortcut with no journey on the road** goes to Journeys with a toast (the diary has no voice notes). **Google sign-ups** take their name from Google (`20261128110000_google_signup_profile.sql`: display_name, then full_name, then name, then the email's first part).
- **Video clips on hold** (founder, 29 Nov): ended on 28 December 2026; see "The moment box, days, clips and covers".
- **Trip notes on hold** (founder, 30 Nov): ended in December 2026; `NOTES_ENABLED` and `EXPO_PUBLIC_WAYFARE_NOTES` are removed (see the Notes tab below).
- **Home tiles** (founder, 30 Nov): `homeTiles` gives each journey its own tile while they fit (3 slots, more on tall screens); only when they do not fit do whole groups fold, finished first, then coming up, then on the road.
- **One welcome screen** (founder, 30 Nov): `/login` and `/register` both show `AuthScreen`; "Continue with Google" serves new and returning people; the email form switches between "Sign in" and "New account". UPI ID in Settings is part of crew (hidden). The sign-out box is a live dialog that follows the backup.

## Founder round: cloud backup by choice, guest journeys, journey wrapped (December 2026)

- **Cloud backup is a choice** (`cloudBackupPref.ts`, `SyncContext`, `useCloudBackup.ts`): states per account on this phone: unknown → off / on, saved under `wayfare_cloud_backup_v1:<user>`. With no saved choice it starts **on** only when this phone already holds the account's synced rows (an update never stops someone's backups) or the account already has trips/entries in the cloud (`hasCloudJournal`: a new phone restores); otherwise **off**. If the cloud can't be asked (offline), it's off for now and nothing is saved, so the next launch asks again. Sync scope is `account && cloudOn`: with backup off nothing syncs (auto, foreground or interval). The Journeys cloud icon (off: `cloud-off-outline`, "Cloud backup is off. Turn it on") asks "Back up to the cloud?" and only a yes turns it on; Settings has a "Cloud backup" switch (turning it off asks first). Journey edits push straight to the cloud only when backup is on. Trip links (trip menu, recap, wrapped) ask to turn backup on first, and a guest is offered sign-in. Live location does not depend on backup.
- **Guests get journeys** (`useCanStartJourney` is true): "Continue without an account" lands on Journeys; journeys, moments, plans and money stay on the phone. Signing in later adopts them (W03) and they stay local until backup is turned on.
- **Journey wrapped** (`journeyWrapped.ts`, `app/trip/wrapped/[id].tsx`): a journey is tracked when its route has at least 2 points and 0.1 km. It is one card, laid out like the year in travel: a persona, four big numbers (distance, days, moments, highest point or photos), the route's shape, where you went, and up to four tiles (longest day, busiest day, mood, climb, time moving, photos, voice notes; `wrappedHighlights` leaves out anything that would read as zero). Below the card: share it as a picture, and the trip link (made after the backup question). It opens from the trip menu, the Route tab, and "Complete & see wrapped" when finishing a tracked journey.
- **Year in travel** (`wrapped.ts`, `app/wrapped.tsx`): the same rule as the journey's card since 1 January 2027: `yearCard` picks four big numbers and up to six tiles from what is known, never "0 km" or "—", and nothing twice (journeys, km, days away, highest point, moments, photos, voice notes; then longest hop, around the Earth, longest trip, busiest month, mood, streak, climbed, early mornings).
- **Kilometres without a recording** (`placeToPlace.ts`): `kmTravelled` (year card, You page, the Road Runner badge) is the shortest way through everywhere the journal says someone was, in time order, as the crow flies: pinned moments, else the place, state or country a moment names on the journey's own days; a journey's destination where no moment was near it; the home city of the profile before the first place and, once the last journey is over, after the last. A state or a country stands for all its known places (`placesIn`), and the way takes the one that keeps it shortest, so it is a least, not a boast. A recorded route counts instead where it is longer. A collection has no order and adds only pinned moments. `km` (recorded routes) and the server's verified distance, which decide the tier, are unchanged. Checks: `place-to-place.test.ts`, the `year` browser flow.
- **Distance and heights** (`wayAlong` in `geo.ts`): the distance of a route, the metres climbed, the drawing of the heights and the wrapped story follow one rule: a flight, or a gap faster than 200 km/h, is neither distance nor a climb. Until 27 December 2026 the drawing counted it as distance (a walk of 5 km, a flight, another walk: "10.0 km" above it, "2016.5 km" under it), and "Climbed" as a climb (from Delhi to Leh: 3,000 m). Nor is a height a climb that changes by more than 50 m and faster than 5 m a second (`heightJumped`): Google's location service can go on giving out the old height at a new place (on the test phone with Android 14 for 45 seconds, and then 883 m more all at once; with Android 16 it didn't). Checks: `stats.test.ts`; on the emulator the route goes on 11 km away and 900 m up (`sub/route-numbers.yaml`; right on [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52138849296) and [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52161690781)).
- **Heights above the sea** (`seaLevel.ts`): an iPhone says how high it is above the sea; Android counts from a smooth mathematical globe (WGS84), and around South India the sea lies almost 100 m below that. Until 27 December 2026 a route along a beach in Kochi lay at −95 m; real phones confirmed it. A table of EGM96, a number for every 2 degrees, corrects each position as it comes in: for routes, the pin of a moment and the SOS text. Routes recorded before keep their old heights. A position without a height (Android then says exactly 0) has none. Checks: `sea-level.test.ts`, `start-without-screen.test.ts`; on the emulator "The diary keeps heights above the sea".
- **Money on an existing moment** (`MoneySheet.tsx`, `app/entry/[id].tsx`): Edit moment can add, change or remove the money spent; it is the moment's linked expense (settlements are ignored), and it moves day with the moment.
- **Small changes**: the "Recording route" pill on Journeys opens that journey's Route tab (`?tab=route`); the expense category "Gear" is retired from the picker and "Others" takes its place (old Gear expenses keep their label); the Route tab explains Precise (a point every 15 s or 10 m) vs Battery saver (about every minute or 25 m); the quick-actions widget draws its own icons (`widgetIcons.ts`, `SvgWidget`).
- **Device checks**: account A turns backup on at its first sign-out ("Back up to the cloud?" → Back up) before the restore checks; new flows check the recording pill (29), journey wrapped (30, after 30a records a Precise route while the script steps the emulator's GPS: battery saver gets no GPS fixes on the emulator) and money added while editing (24); the guest check makes a journey without an account and confirms it survives an offline cold start.

## Continue with Apple (iPhone, December 2026)

App Store guideline 4.8 requires Sign in with Apple beside Google. On iPhone only (`appleSignInSupported`: iOS with the native sheet; Android and web never show it), the auth screen shows Apple's own button above Google's.

- **Flow** (`src/lib/appleSignIn.ts`): server provider check (`/auth/v1/settings` `external.apple`; offline throws, switched off shows a message) → Apple sheet with the SHA-256 of a one-time nonce → `signInWithIdToken({ provider: 'apple', nonce: raw })`. Closing the sheet is `cancelled` (no error shown). A missing token or a Supabase refusal is an error; nothing falls back to a browser.
- **Name**: Apple shares the name only the first time. It is written to the profile and user metadata only when the account was created within the last two minutes (`isNewAccount`), so an existing account (same email via Google) keeps its chosen name. That write never blocks or undoes the sign-in; a failure is reported without the name.
- **Overlap**: the auth screen holds one sign-in at a time (`signingIn` ref) across Apple and Google; the session change itself goes through the existing `AuthRouteGuard`, so no new navigation.
- **Server**: the Supabase Apple provider must list the bundle ID `app.ariyoo.wayfare` as a client ID. Until it is switched on, the button explains that Apple sign-in isn't available.
- **Deleting an Apple account** (W39, `revokeAppleBeforeDelete`, `supabase/functions/apple-revoke`): on iPhone, for accounts with the `apple` provider, Apple's sheet gives a fresh code first; closing it aborts with nothing deleted. The function (signed-in callers only) exchanges the code, refuses an Apple ID that isn't the caller's identity, and revokes. If Apple or the function fails, deletion continues (it must always work) and the failure is reported without details. Android cannot ask Apple and deletes as before. The function is not deployed until its Apple key is set (it answers 503 without one).

## iPhone Live Activity, widgets and shortcuts (December 2026)

- **Live Activity** (`src/lib/journeyActivity.ts`, rules in `journeyActivityRules.ts`, layout `src/ios/JourneyActivity.tsx`): iPhone's counterpart of Android's foreground-service notification. States: none → route / live / route+live → none. It follows the shared location service (W18): `refreshLocationUpdatesLocked` syncs it after the OS service starts and when nothing is wanted; `stopLocalLocationUpdates` ends it. All transitions run under the location lock, including the background task's distance refresh (at most every two minutes, iOS only). A new recording or a different journey restarts the timer; adding or ending a live link keeps it. If the person dismissed it, the next sync starts a new one; leftovers from an earlier run are ended so there is only ever one. Every error is swallowed and reported without details: the Live Activity can never stop or fail recording. The Lock Screen shows a timer and distance only (no journey title, no place, no coordinates). Tapping opens the journey (route) or Safety (live only).
- **Journey widget** (`src/lib/iosWidgets.ts`, `iosWidgetRules.ts`, `src/ios/TripWidget.tsx`): the same content as Android's journey widget (`widgetView.ts`), as a week of timeline entries (one per midnight that changes the text), written where Android writes its snapshot (`refreshWidgets`) and cleared on sign-out / wipe (`clearWidgets`).
- **App-icon shortcuts**: one list for both platforms (`appShortcuts` in `quickActions.ts`).
- `expo-widgets` and `@expo/ui` are excluded from Android autolinking (package.json), so Android's native build does not change. `ios-widget-layouts.test.ts` runs the converted layouts with only SwiftUI names, so a reference outside the layout fails in tests rather than showing a blank widget. A device check is still required (Live Activities and widgets cannot run in tests).

## Fixes round and Notes tab (December 2026)

- **Unsaved moment across tabs** (`trip/[id].tsx`, `JournalTab`): the journal stays mounted, hidden, while another tab is open, so the composer's words, photos, voice notes and money survive. `onDraftChange` feeds `useDiscardGuard`: leaving the journey with a draft asks first; deleting or leaving the journey goes through `leave` and is not asked. Returning to the journal (`active` false → true) reloads moments and the photo grid.
- **Moments pin by themselves during a journey** (`autoPinRules.ts`, `autoPin.ts`, `JournalTab`; December 2026): on a journey you own or edit whose dates include today and that isn't completed, a moment with something in it (words that rest for 1.2 seconds, a photo, a voice note or money) reads the place once (`placeHere`).
  - Only for a moment of now: `autoPlaceFits` (the 30 minutes of `pinFitsMoment`). A moment on another day of the journey, or with the time of an older photo, gets neither the point nor the name. The time is looked at again for the box and at Save.
  - Permission: `granted` reads. `undetermined` shows a line in the box ("Add the place you're at by itself on journeys?", `AutoPlaceLine`): **Yes** brings the phone's or browser's question, **No thanks** switches the setting off. After a yes (`wayfare_auto_pin_told_v1`) the phone's own question comes straight away next time (Safari forgets its answer). At most one question per opening of the journal (`autoAsked`). `denied` stays silent. Where location was allowed already, the first place that comes by itself says so once in the same line, and that people with the trip link see it where a link is on.
  - It never opens a window of the phone's (`placeHere({ quiet: true })`, `mayReadPosition`; 30 December 2026). Android opens its permission window for every request, also when location is allowed: nothing is seen of it, but it closed the keyboard in the middle of a sentence (measured: 9 of 10 times), and a Back pressed then left Wayfare. So what is allowed is read, not requested, and the question for better accuracy is left to a tap on the pin. Checks: `location-lifecycle.test.ts`, device check `keyboard-stays`.
  - The place shows in the tray like a tapped pin; × drops it for that moment (`autoOff`, kept with the unsaved moment as `noAutoPlace`), and a place picked by hand wins. Save waits up to 2.5 seconds for a reading still under way, then saves without one, and never asks. Emptying the box or saving forgets the reading; one that returns later is ignored (`autoFix` compared).
  - Setting: Settings › Privacy and security › Pin moments during journeys (on by default, `wayfare_auto_pin_v1`), read before each reading, so a change counts at once. The everyday journal, partners, crew and computers (they only guess where they are) keep the tap. Checks: `auto-pin.test.ts`, browser flow `auto-place`.
- **A trail from moments** (`momentTrail.ts`, `RouteTab`, `TripMap` `dashed`): with fewer than two recorded points, the Route tab joins the journey's pinned moments from its own days in time order (the owner's, not those of Trip Partners) as a dotted line, labelled "Trail from N moments · not recorded", with "~X km Between moments" in place of Distance. It counts toward no level or badge and is not exported; a recording replaces it. Checks: `moment-trail.test.ts`.
- **Moment save retry** (`JournalTab.save`): the first Save of an attempt fixes `{ entryId, expenseId }` in `saveAttempt` (ref, set before any await; `saveLock` still drops a second tap). A failed try keeps the draft; the next Save upserts the same moment and expense, deletes the expense when the money was taken off, and only adds photos not yet stored. Success clears the attempt, and so does emptying the composer (`hasDraft` false): a new moment written after a failed one gets new ids instead of replacing the half-saved moment.
- **Plan's empty days** survive a tab switch (`extraDaysByTrip`, in memory per journey, until the app closes).
- **Sign-out vs sync** (`AuthContext.signOut`): `signOutThisPhone()` runs under `withJournalLock`, after a running sync. `runSync` removes journeys the cloud no longer lists only if `sessionVerified` still holds after the reads.
- **Share-in screen** (`shared.tsx`): unmounting (back, swipe, Cancel, Save) calls the latest `resetShareIntent`, so the screen doesn't reopen; a second share while it is open replaces the words.
- **Diary day** (`journal.tsx`): `AppState` → `active` on a new day reopens today's page.
- **Pull rule** (`syncRules.shouldApplyRemote`): an unsynced local row always stays; a synced row follows the cloud whenever the timestamps differ (older or newer), so the last push reaches every phone. Unparseable remote time: keep local.
- **Route upload** (`pushTrackPoints`): a refused batch is retried per journey; a journey still refused is skipped for the rest of that sync (`listPendingTrackPoints(…, skipped)`) and retried next sync.
- **Photo deleted during upload** (`markEntryMediaUploaded`): the post-upload update only touches a row that still exists (marked synced only if `updated_at` is unchanged); a vanished row's cloud row and file are removed (best effort).
- **Complete & see recap**: one run at a time (`completingRef`, set before any await); a failure toasts and leaves the journey as it was saved.
- **Live viewer** (`live/[id].tsx`, `fetchLiveShare` throws on RPC errors): null data is "Link expired"; a failed refresh keeps the last position with a warning; a failed first load offers Try again.
- **Quiet failures**: deleting a moment or expense and saving the budget toast on failure and keep the screen as it was.
- **Notes tab** (`NotesTab.tsx`, `tripNotes.ts`; tab value stays `pack` for old links): a packing-list card (opens `PackingTab`, back returns) and the journey's notes, stored in `trips.notes` as blocks separated by an empty line, first line `Title: text` (no schema change; older text reads as untitled notes). Tap copies; editors add, edit and delete in a sheet. Each write re-reads the journey (`getTrip`) and applies the change to the notes as saved now (`changeNote` matches the stored block); a note changed meanwhile refuses the write and keeps the sheet open with what was typed. Unchanged notes are written back byte for byte (`raw`). One save at a time (`savingRef`); limit 20,000 characters in all, refused rather than cut. Two phones editing notes at the same moment still resolve as last push wins for the whole text.
- **Share-in note** (`saveSharedNote` → `addSharedNote`): owners and admins can keep shared words as one more note (empty lines inside become single line breaks); a full journey refuses instead of cutting. The shortcut is "Trip notes"; the widget button says Notes; both open the Notes tab.
- **Checks**: `trip-notes.test.ts`, `spend-line.test.ts`, `sync-rules.test.ts`, `quick-actions.test.ts`; device flow 23 opens the packing list through Notes. Not yet tried on a phone: share-screen back, two-phone edits, the notes conflict message.

## Launch round: build 8 and 9 (15 Dec 2026)

- **UPI removed** (founder, 15 Dec): no UPI ID in Settings, no Pay/Request sheet in Settle up; every transfer shows only "Paid" (records it). `upi.ts` and its test are gone; `upiIds.ts` only clears IDs an older test version saved, called from `wipeDevice`. Older notes above about UPI describe what was removed.
- **Settings refresh**: same handlers and dialogs, new layout. Top card (account or "without an account", backup line, Sync now / Sign in), then rounded groups: Journal (daily reminder + hour chips, packing reminders, gallery copy), Appearance (Light / Dark / Phone), Privacy and security (app lock, push only with crew/social, usage reports), Help (feedback, Rate Wayfare → Play page, support, privacy, terms), Account and data (cloud backup, sign out, delete account). "Remove journals from this phone" shows only without an account; signed in, "Sign out & remove from phone" covers it (a signed-in wipe left older routes undownloaded: the track cursor isn't reset).
- **Theme default is Light**; a saved choice (including Phone, stored as `system`) still wins.
- Build 8 also: journey screens show "no longer on this device" + Go back instead of an endless spinner; currency change asks and can convert the budget; Mark complete toasts with See recap; Play in-app review once after a recap celebration (`askForReview.ts`).

## Sharing and backup audit fixes (15 December 2026, WF-01 to WF-05)

- **WF-01 Story link stop offline** (`storyStopQueue.ts`, `shareTrip.ts`, `SyncContext.tsx`): a stop the server didn't confirm is kept in its own list (`wayfare_story_stops_v1`), apart from cloud backup. While signed in to that account it is retried on launch, on return to the front and every 30 s while waiting, with or without backup; the retry changes only `visibility` for that `share_id` and the entry goes only when `get_trip_story` stops answering. The trip's Share sheet shows "Old link still shared" until then.
- **WF-02 Phone-only covers and clips** (`countPhoneOnlyMedia`, `backupStatus.ts`, Settings): covers and video clips are never backed up. The sign-out box and "Remove journals from this phone" name them and offer to copy them to the gallery first (`copyFilesToGallery`).
- **WF-03 Guest "Make a trip link"**: the guest now gets the sign-in question from `ensureBackup` instead of the sheet just closing; cancelling leaves the journey open.
- **WF-04 Account deletion** (`accountDeletion.ts`): cloud deletion and phone cleanup are reported apart; after the account is gone, a cleanup failure says "Account deleted" and "Try again" repeats only `wipeDevice`.
- **WF-05 Backup line** (`backupLine`): Home and Settings show the same words: state, last good backup, waiting changes and phone-only files. "Everything is backed up" became "Backed up".
- **Route maps after "Remove journals"**: `wipeDevice` now resets the route download position (`resetTrackCursor`), so with backup on journeys come back with their routes.

## Launch audit (22 December 2026)

- **Sheets open every time** (`src/ui/Sheet.tsx`): every opening gets its own panel. The library kept one modal for all openings, and when the page re-rendered just as a panel finished closing, the next opening reused the closed one and never slid up (often with phone animations off, rarely with them on; the `plan-move` failure in the emulator checks). A closed panel draws nothing. A tap outside in the first 0.4 seconds is the second half of a double tap and is ignored; before, a double tap opened and closed the sheet at once. Screen readers find one "Close" button behind the sheet.
- **Ended live links keep no position** (`20261222090000_ended_live_links_keep_no_position.sql`): any write that finds a link ended clears its position, whatever the app version, and the nightly clean-up deletes links a day after they ended. The page itself already hid the position.
- **Story page while photos still go up** (`apps/corporate-web/wayfare/story`, 29 December 2026): the words of a journey go up first and its photos after them, so a link can be opened when half of them are there (115 photos took two minutes). The page used to show what there was, without a word about the rest, until it was opened again. Now each photo is loading → ready, or loading → (four retries, a new address from the second) → failed, "tap to try again". The page asks `get_trip_story` again while it is on the screen: after 4 s, every 5 s while photos arrive (and 40 s after the last one, with "Photos are still arriving"), then ever less often, to once a minute, and not at all after half an hour without a change; coming back to the page or into signal starts it again. A moment that is only a photo shows a place that is loading for the first seconds, then is left out as before. Photos that are there are kept: never fetched again, and the line being read stays where it is. A link that is turned off takes the journey off an open page too. The server and the app are unchanged.
- **Link pages** live only in `apps/corporate-web/wayfare/{story,share,live,invite}`. The copies under `docs/` forward there with the link's id, so links made by old builds keep working.

## Weak connections and moved files (22 December 2026)

- **Requests end** (`timeLimit.ts`): Expo's `fetch` has no time limit on Android, so on a dead connection a backup stayed "syncing" until the app was closed, and the diary, sign-out, "remove journals" and route points waited behind it (they share the journal gate). Every Supabase request now gives up after 60 s, also when the answer stops halfway; weather, rates and the sign-in-provider check after 12 s. The error is named `AbortError`, so the Supabase client doesn't repeat it.
- **Sync stops early** (`NoAnswer` in `sync.ts`, `neverAnswered` in `syncRules.ts`): syncing → no answer → partial, the rest skipped and tried again next time. A refusal (it carries the server's code) still only skips that row. Photos and voice notes: two in a row without an answer end the sync, one alone doesn't.
- **Offline with an expired token** says "Couldn't reach Wayfare", not "Sign in again". Settings shows sync problems in plain words (`backupProblems`).
- **Diary opens at once** (`ensureEverydayTrip`): an existing diary is returned without waiting for the gate; creating or merging one, or a removal being under way (`removingJournals`), still waits.
- **Crew unknown** (`mayReconcile(…, complete)`): when `my_trip_shares` fails, nothing is removed, even though your own rows came back. Before, friends' moments, plans and photos disappeared until the next good sync.
- **iPhone folder moves** (`movedFolder.ts`, `followMovedFiles`): file addresses saved before an app update or a phone change are rewritten when the database opens.
- **Position** (`position.ts`): starting a live link, sharing a location in chat and Nearby give up after 20 s with a message. Removing journals also clears the picture cache.
- **Unsaved moment across an app restart** (`momentDraft.ts`, `momentDraftStore.ts`, `useKeptMoment.ts`): Android closes the app to free memory, most often while the camera is open, and the moment being written went with it. States per journey: empty → being written (stored on the phone 0.6 s after a change, and at once when the app is left) → saved / emptied / left with "Discard" → removed. After a restart: stored → offered once on Journeys ("Open"), or opened directly when Wayfare's camera or picker had been open less than 30 minutes before → back in the box when the journey's Journal tab shows. The photo comes from the picker's pending result, else from the file the camera wrote after Wayfare stepped aside. `saveAttempt` is stored too, so finishing a half-done Save updates that moment and adds only the photos not yet stored. One page per journey owns the stored moment. "Remove journals", deleting the journey and the page closing in the foreground remove it; the page closing in the background does not. The launch clean-up leaves voice notes it points at. Nothing in it is logged or sent.
- **Messages** (`ToastContext`): each message is its own bar. A message sent while the last one was fading out never showed; one that replaced another kept only the time the other had left. With a button they stay 7 s.
- **Checks**: `moment-draft.test.ts` and phone flows 31 and 32; `time-limit.test.ts`, `moved-folder.test.ts`, `sync-rules.test.ts`; the diary, the friend's moment, the ended backup and its message in a browser build against a stand-in server that stops answering. Not yet tried on a phone.

## A tap counts once (23 December 2026)

Android hands the launch an app started from (a link, a shortcut, a notification) over again when it reopens the app
after closing it to free memory. The page behind it opened again, long after the tap.

- **App-icon shortcuts and widget buttons** (`launchMark.ts`, `appShortcuts.ts`, `app/quick/[action].tsx`): their links
  carry a mark (`?k=`). States: mark on the buttons → tapped (`new`: its page opens, and the shortcuts and widgets get
  the next mark) → the second half of a double tap (`again`, within 3 seconds: this page steps aside, and the one the
  first tap opened stays) → handed over again later (`old`: Journeys, a normal start). A link without a mark (`unknown`: from the
  build before, or typed) opens the page, and "Record" opens the journey without starting to record. iPhone hands
  nothing over twice: no mark there. While the app lock is on, nothing is followed until it is opened.
- **Notifications** (`openedNotification.ts`): tapped → remembered (the last 20, by number and time sent, because a
  reminder uses its number again) → its page opens; handed over again → nothing opens.
- **Money in a moment** (`JournalTab.tsx`, `attachMoney`): the number of its expense is kept with the moment before it is
  written, so a Save that was cut short and repeated adds it once.
- **Checks**: `launch-once.test.ts`, `quick-actions.test.ts`, `widget-view.test.ts`; on the phone (`device-checks.sh`):
  a used shortcut and a used notification after Android closed the app; a double tap with Wayfare open in the background.

These marks work in every build. Store builds after build 11 also have the start screen below, which drops what is old
before the app's code sees it.

## Photos upload one at a time (23 December 2026)

A backup used to hold the journal (`withJournalLock`) until its last photo was up, which takes minutes with many photos
or a slow connection. A trip link made meanwhile joined that backup, which had already sent the journey without the
link, and ended in "Couldn't publish the story": nearly every first link, because backup is switched on for it.

- **Backup** (`syncAll`): words, plans, money and routes both ways in one turn → each photo or voice note in a turn of
  its own (`sendMedia`: still signed in, still on this phone → file → row) → finished (`backupFinished`). Signing out
  waits for one photo at most; the ones left stay on the phone for the next backup.
- **Trip link** (`shareTripStory`): off → words sent in a turn of their own (`pushWordsNow`, which never joins a running
  backup) → the page answers → photos get up to 10 s → the share sheet, with a note when some are still going. The page
  not answering: off again, with a message. One link at a time per journey page.
- **Turning a link off** (`stopStory`): on → noted on the phone → straight to the server, no turn needed → off once the
  page no longer answers, else noted and tried again. **Deleting a journey** (`deleteTripAndLink`) turns its link off the
  same way, with backup off too, and before a backup sends the deletion (its public picture can only be removed while
  the cloud has the journey).
- **Refused only because its journey or moment isn't there yet** (`waitsForParent`): written while the backup ran →
  waits for the next one, without the red "not backed up" line.
- **Removing journals from the phone** waits for a running backup, photos included; a diary opened meanwhile is a new
  one. **Deleting the account** (`withBackupStopped`): the photo on its way arrives → nothing more goes up → files and
  account deleted → signed out. A failed deletion lets backups go on.
- **Saving a journey** is done once it is on the phone; the cloud follows.
- **Checks**: `backup.test.ts` and `while-photos-upload.test.ts` run the real code on a real SQLite database with a
  stand-in cloud (`standInCloud.ts`); phone flows 33 to 36 make a link while photos upload, open it as anyone, turn it
  off, and delete a journey whose link is on.

## Sign-in screens (23 December 2026)

- **An account comes first** (founder, 23 Dec): "Continue without an account" is gone from the sign-in screen and `continueAsGuest` with it. `isGuestMode` still reads the flag older phones saved: they keep their journal open, Journeys shows a "Sign in" card, and signing in adopts the journal (W03) and clears the flag (`endGuestMode`). Nothing sets it any more. Signed out and not such a phone, `AuthRouteGuard` sends every journal screen to sign-in (`accountRoutes.ts`), so a link or shortcut is no way round it.
- **Google in the browser** (`googleWebRules.ts`, `googleSignIn.ts`, `corporate-web/wayfare/google/`): idle → trip kept in SecureStore (`state`, `rawNonce`, time) → Google → ariyoo.app page → `wayfare://auth-callback?id_token&state` → `signInWithIdToken` → signed in / cancelled / error. An answer whose `state` isn't this phone's trip, or older than 30 minutes, is ignored. The return link still arrives twice on Android; `finishing` is keyed by `state` (or Supabase's code). Fallback to Supabase's own redirect: page not up, refused once, or two trips unanswered.
- **Signed in with no signal** (`keptSession.ts`, `AuthContext`): the auth client says "nobody" when an expired token can't be renewed (after about 25 s of tries). The app now opens at once with the session kept on the phone; a session event replaces it, and only `SIGNED_OUT` (the server refused it, or the person signed out) ends it. `neverAsNobody` turns a request that would go out with the public key while an account is kept into "Network request failed", so a half-working connection can't read as an empty journal.
- **Checks**: `google-web.test.ts`, `kept-session.test.ts`, `account-routes.test.ts`; device `e2e/signin-checks.sh`.

## A live link that runs out by itself (24 December 2026)

Nobody taps "Stop sharing" when a link's time is up. `getLiveShareState` forgot the link, but nothing told the phone's
location service, so its notification and readings went on (nothing was sent or saved). `settleLocation` now makes the
service follow, from the first of these that happens:

- **A reading arrives** (`WAYFARE_LOCATION_TASK`), also off screen. On Android a live link alone asks for one every minute
  even when the phone lies still (`distanceInterval` 0); only movement of 25 m or more is sent (`movedSince`), as before.
  A phone in deep sleep hands readings over later, so there the stop comes later too.
- **The alarm for the link's end** goes off: app on screen, or iPhone.
- **The app comes back to the screen**, or **opens** (`resumeLocationOnLaunch` switches off what was left on).

Live-only → expired → stopped. Trip-and-live → expired → trip-only: the service is never stopped and started again for
this, because Android refuses a start from the background and the route would be lost; its notification changes once the
app is on screen. **Checks**: `location-lifecycle.test.ts`; device checks put the phone's clock ahead (flows 37 to 39).

## Without signal, signed in since more than an hour (24 December 2026)

The sign-in token lasts an hour; without signal it can't be renewed, and the auth client answers "nobody is signed in"
after trying for about 25 seconds. Since the app opens with the account kept on the phone (`keptSession.ts`), people meet
this state inside the app:

- **Live link, stop.** A position on its way (`pushLiveLocation`) no longer holds the live-link queue: only the note that it
  arrived takes its turn. Tapping "Stop sharing" cancels it and stops the phone's location at once; before, the tap waited
  behind it (24 seconds in the test). Each request gives up after 20 seconds in all, waiting for the sign-in included.
- **Live link, end on the server.** The link ends by the server's clock (`expires_at: 'now'`), so a phone that runs fast no
  longer leaves it open for the difference.
- **Asking for the account** (`signedInSession`, rule `sessionOrWhy`): account on the phone → "no connection"; no account →
  "Sign in to …". Used by live location, uploads, saving one journey, and the profile.
- **Crew count** (`refreshCount`): when the account can't be looked up, the journey's owner is left as it is.

**Checks**: `live-share-no-signal.test.ts` (the app's own code and sign-in client on a stand-in phone), `supabase/tests/http`.

## Opened again after Android closed the app (25 December 2026)

Android keeps the place of an app that it closed to free memory. Opening it again, it makes the start screen anew with
what opened the app the last time, then hands over what was tapped just now, and only then does the app's own code start.
`withFreshStart` (`app.config.ts`) puts this into Expo's `MainActivity`; it needs a store build, and builds up to 11 don't
have it.

- **From the icon or the list of recent apps**: made anew → what opened it the last time is dropped → Journeys.
- **By something new** (a share, a link, a shortcut, a widget, a notification, Google's answer from the browser): made anew
  → the old one is dropped → the new one arrives before the app is loaded → it counts as what opened the app, and its page
  opens. Expo lost it: its start screen passes nothing on until the app's code, with the last fix over the air, is loaded.
- **While Wayfare is open or still in memory**: as before, the libraries hand it on.
- **Text or display size changed in Android's settings**: the screen is made anew too, and opens on Journeys.

`withWholeLines` keeps the last word of lines on Android 15 and newer, also from the next store build on.

**Checks**: `start-screen.test.ts` (on Expo's own start screen, and on what the libraries read); on the phone
(`device-checks.sh`): a used link and a used share are a normal start, a photo shared and a shortcut tapped right after
Android closed the app arrive.

## Rows inside a panel (25 December 2026)

- **Panels leave sideways swipes to their rows** (`src/ui/Sheet.tsx`, `activeOffsetY`): a finger on a panel → 10 points up
  or down → the panel follows and may close; sideways → the row under it moves. Before, the panel took every movement on
  Android, so no row inside one could be swiped: the days in "When did it happen?" and "Add expense", the kinds of
  expense, "Paid by".
- **A row opens with what is chosen in sight** (`src/ui/ChipSelect.tsx`, `scroll`): opened → at its start, or, when
  nothing of the chosen label would show there (the days: when it wouldn't show as a whole, `whole`), with that label in front → from then on it stays where your finger left it.
- **Days for a moment** (`dayChoices` with `soFar`, `whenRules.ts`): today, then back to day 1. Days still to come aren't
  offered (a moment there was refused anyway) and no longer stand in front of the ones you want. Money keeps every day of
  the journey: a hotel can be paid ahead.
- **Label of a note** (`noteKind`, `tripNotes.ts`): none → Wi-Fi password, Address, Check-in or Phone when the title names
  it → "Other" once it is tapped or a title of your own is typed. "Other" clears the name of another label and keeps a
  title you typed.
- **Checks**: `when-rules.test.ts`, `trip-notes.test.ts`; on the phone (`device-checks.sh`, also alone with
  `CHECKS=rows`): flows 46 to 52, with a finger that moves along the row itself (`row_check.py` reads what is in sight).

## Final audit (26 December 2026)

- **Sign-out is this phone's, and always ends** (`signOutHere.ts`, `signOutThisPhone`): signed in → `/logout?scope=local`
  (other phones stay signed in) → signed out here. The server gets 5 s; with no answer the stored session is removed and
  the phone is signed out anyway. An access token that has run out can't sign the person back in afterwards.
- **"Sign out, keep journals here"** (`settings.tsx`, `signOutBusy`: null | keep | wipe): the box stays open with a
  spinner until it is done, and stays open with the reason when it failed.
- **A new day with an unsaved diary page** (`journal.tsx` `open`): what was typed yesterday is saved on yesterday's page
  first; the pages turn to today only when nothing is left unsaved.
- **Opened on a day** (`/journal?day=YYYY-MM-DD`): Search and "On this day" open the diary on the day they found, once;
  the parameter is then cleared, so turning pages or coming back doesn't jump again.
- **Diary reminder** (`diaryReminder.ts`): permission is asked before the old reminder is taken away, so a "no" leaves
  what was set. Removing the journals from the phone also removes the reminder.
- **Failures say so** (`useSafeAction(…, failed)`): deleting a photo, voice note, moment or plan stop, ticking a plan or
  packing item, and renaming the diary show a message instead of silently doing nothing.
- **New profile photo** (`profile/edit.tsx`): the old picture is removed only once the profile points at the new one.
- **A moment's `updated_at`** is when it was saved, not when it happened, also on its first save.
- **Journey opened by its link, in the app** (`share/[shareId].tsx`): loading → journey | "Journey not found" (the link
  is off) | "Couldn't open this journey" with Try again (no answer from the server).
- **What a link never shows** (`wordsForLink` in the app, `wordsOf` on the website's page): voice notes, written out or
  not, and that money was added. A moment with nothing else to show is left out and not counted.
- **Feedback of a deleted account** (migration `20261226150000`, on the live database since 27 December 2026):
  the account's id and the reply address go; the message stays.
- **Checks**: `sign-out.test.ts`, `diary-reminder.test.ts`, `transcript.test.ts`, the website's `tests/e2e.mjs` (also in
  Firefox and Safari's engine on GitHub), `supabase/tests/test_zz_feedback_forgets_accounts.sql`.

## Second round of the launch audit: what the outside reports found (26 December 2026)

- **Photos belong to their moment's journey** (migration `20261226170000`, on the live database since 27 December
  2026): a photo row can't point at a moment in someone else's journey (your own two everyday journals may still
  merge), only its author changes its file, and a trip link, its cover and its preview use the journey's own photos only.
- **Crew is off on the server too** until it launches (same migration): adding a traveller by username, looking one up and
  the invite links are refused. Before crew launches, grant them again as `supabase/tests/crew_on.sql` does.
- **Trip link**: private → on → off. Off is final for that link id: the database refuses to open it again and gives the
  journey a new time, so a phone that still thought it was on takes the change. A moderator's "Turn off story link" also
  removes the public preview picture.
- **What an edit sends** (`sync.ts`): the link goes up only when it was turned on or off on this phone since the last
  backup (`trips.share_changed`, phone database version 7); the phone takes the link's state from the cloud otherwise.
  Rows go up in batches with the same fields, so one journey's missing field never empties another's.
- **A deleted journey** stays in the cloud until its link is off there: only then can its picture still be removed.
- **Live links stopped without an answer** (`liveShare.ts`): a list (it was one place), each tried every 15 s for 30
  minutes and whenever the app opens, for a week. The retries don't hold up starting or stopping. "Share live" while one
  is on gives that one.
- **Another account on a phone whose journal is empty** (`ownership.ts`, `wipeLeftovers`): checking → last person's details
  removed (emergency contacts, UPI IDs, packing lists, pins, drafts, unsent deletions) → adopted. If they can't be
  removed, it says so and can be tried again.
- **App lock**: windows of their own (full-screen photos, calendars) close while the app is locked or covered
  (`AppModal`); a lock setting that can't be read counts as on; turning the lock off needs the check unless the phone says
  for certain it has none; 10 minutes away with the camera or a picker open locks too.
- **A voice note starts by itself** only for a tap on Wayfare's own shortcut or widget (`recordPass.ts`), never from a link.
- **Password reset link**: checking → whose link it is → for another account than the one signed in here: refused.
- **Live page** (website and app): one question at a time, given up after 20 s; ended is final. A late answer from before
  it ended can't bring the position back (`answersInOrder` in the app).
- **A journey's public page**: photos asked for → shown | asked once more → shown | "The photos could not be loaded" with
  Try again; photos beyond what the server signs (500) are counted in a line instead of missing silently.
- **Checks**: `two-phones.test.ts`, `live-share-no-signal.test.ts`, `ownership.test.ts`, `lock-hold.test.ts`,
  `app-modal.test.ts`, `record-pass.test.ts`, `supabase/tests/test_zz_security_round2.sql`.

## A connection that dies without a word (27 December 2026)

Android sends all of the app's requests to the server over one open connection. After a tunnel or a long stretch without
signal it can be dead without anyone saying so, while new connections work. Giving up on a request (`timeLimit.ts`) doesn't
close the connection under it, so every retry went into the same dead one, and by using it kept the phone from closing it.

- **The line to the server** (`secondLine.ts`): first line → no answer has begun after 15 s → second line → the first has
  rested for 6.5 minutes → one request tries it again, on a new connection, while the others go on over the second →
  answered: first line. The second line is the `fetch` that comes with React Native (`whatwg-fetch`); its connections are
  separate from those of Expo's `fetch`, which is the app's normal one.
- **Both dead**: the first is left alone until it has rested, because the phone closes a connection that nobody used for
  five minutes. Asked sooner, it would answer from the dead one, and the five minutes would begin again.
- **What changes nothing**: requests that fail at once (no signal), and requests the app takes back.
- **The silent request** isn't sent again by the line. Who asked decides that: a stopped live link after 15 s, the backup
  after a minute, a position with the next reading. A write is never sent twice behind their back.
- **Off the screen** Android stops the app's timers, but not while a reading is being worked on (`expo-task-manager`), so
  the limits hold there too.
- **Photos** go up with `expo-file-system`, which has a time limit of its own that lets Android notice a dead connection.
- For Android, where this was reproduced. An iPhone has not been checked for it.
- **Measured** on Android 14, the app's connection cut on purpose, before and after: a stopped link ends (over 20 minutes,
  28 s), a moment written then is backed up (over 20 minutes, 95 s), a position reaches the link with the app off the
  screen (16.5 minutes, 81 s), a stopped link ends when the new connection dies too (18 minutes, 4.5 minutes).
- **Versions without it**: flight mode on for ten seconds and off again ended the link in 11 s, also during a route.
  Swiping the app away and opening it again took 7 s, but does nothing while a route is being recorded: Android keeps the
  process for the location service, and the dead connection with it.
- **Checks**: `second-line.test.ts`, `live-share-no-signal.test.ts`, and on the emulator `CHECKS=dead-line`,
  `dead-line-away` and `dead-line-ways-out`, which cut exactly the app's open connections.

## Android 16's allowance doesn't stop a route (27 December 2026)

Android hands every position to Wayfare in a short job. Off the screen an app may spend
[half an hour a day on such jobs](https://developer.android.com/topic/performance/power/power-details), since Android 16
[also while a location service runs](https://developer.android.com/about/versions/16/behavior-changes-all). With a live
link on and no signal, Wayfare holds a position for up to 20 s, so it looked as if a long route could stop. It doesn't:

- **Measured** on Android 16, no charger, 15 minutes allowed, a route and a live link on, 42 minutes without signal: the
  positions were held for 22 minutes in all, Android had counted none of it, and the route went on.
- **Why**: each position Android hands over puts Wayfare on its list of exceptions for 20 seconds (`LOCATION_PROVIDER` in
  `dumpsys deviceidle` and `dumpsys activity processes`), and the counting stays off for 3 more minutes.
- **So don't let go of a position early.** Android then stops the app's timers, and a phone in the pocket may fall asleep
  while the position is still on its way to the live link.
- **Check**: on the emulator `CHECKS=allowance`, about an hour. It fails if Android ever ends the exception.

**The phone in a pocket.** An emulator counts as charging, so its Android never sleeps, and the other checks don't see a route
the way most are recorded. `CHECKS=pocket` takes the charger away and switches the screen off, then counts for three minutes
each: awake, in Android's light sleep, in its deep sleep, and with Battery Saver on. Every position was in
the diary each time, and the live link had the newest one ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52165661424), [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52139908031)).
Battery Saver lets only an app on the screen have positions ("FOREGROUND_ONLY"); a route with its notification counts as that.
The battery savers some makers add on top (Xiaomi, Samsung and others) are not in an emulator.

## A call to the diary that Android refuses (27 December 2026)

Expo's library finds the open database, and every question to it, by a number in a list. On Android it reads that list
without the lock under which others change it ([expo#50939](https://github.com/expo/expo/pull/50939), repaired in Expo
58.2, not for Expo 57). While the list is being enlarged, something open can look closed, and the call is refused before
it begins: "Cannot use shared object that was already released", or "… to the SharedObject, because it doesn't contain
valid id". It can hit a write as well as a read.

- **Seen** once, on Android 16 in a full check: the Route page said "No route yet" over 7.5 km of route. Twelve seconds
  later recording was started, the page asked again, and the route was there at once. Starting from that page also changed
  the accuracy from Precise to Battery saver. 144 more openings (`CHECKS=open-route`) didn't show it again.
- **Provoked** with a throwaway app ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52096852936),
  [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52100494506)): 120 starts, each with 400 readings
  and 400 writes on two databases of its own, while thousands of other objects entered the list. With the library alone 10
  calls were refused; 5 readings failed, and 3 of 48,000 writes were missing afterwards. With `refusedCall.ts` 11 refused
  calls were made again; nothing failed, and each of the 48,000 writes was there once.
- **A call to the diary** (`refusedCall.ts`): refused → made again at once → again after 10, 50 and 250 ms → only then an
  error. A reading begins again as a whole; of a write each of its three steps by itself, so nothing is written twice.
- **The Route page** says that there is no route only once it has read it. Recording starts with the accuracy that was
  chosen last; the page used to write its own default over it.
- **Elsewhere**: requests to the server, photos being made smaller and voice notes use the same list, with a handful of
  calls each. A refusal there is a failed try like any other: the app or the person tries again.
- **With Expo 58.2 or later** `refusedCall.ts` can go.
- **Checks**: `refused-call.test.ts`, on the library's own code; the tests of backup, restore and two phones run with every
  seventh call refused; on the emulator `CHECKS=open-route`, and every check says how many calls were made again.

## A start without any screen (27 December 2026)

Off the screen Android can end Wayfare, for example when the phone runs short of memory. While a route or a live link is
on, it starts the app again by itself for the next position, within three seconds on the test phones, and the location
service with its notification too. No screen is shown then, so expo-router loads no screen's file, not even
`app/_layout.tsx`. That was the only place where the app told the phone what takes a position in.

- **Before**, with `CHECKS=ended` ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52103698548),
  [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52103706386)): a route was being recorded, a live link was
  on, and the app's process was ended twice. 28 and 21 positions came in the 100 seconds after the first end; none was
  saved, and the live link stood still until Wayfare was opened. The positions waited in memory: opening saved those from
  after the second end, but only 5 and 4 of those from before it.
- **Now** `index.js` tells the phone at every start (`positionTask.ts`). The diary and the server's code load with the
  first position: Android also starts Wayfare without a screen for the home-screen widgets, which don't need them.
- **After**, the same check ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52107929296),
  [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52108172083)): 20 of 21 positions were saved after the first
  end on both, 24 of 25 and 20 of 21 after the second. The live link went on each time.
- **Over the air**: Android's own start runs the newest update on the phone, like any other start (measured with
  `UPDATE=01a2b576` in [this run](https://github.com/prasadamal/ariyoo-clone/actions/runs/52106009301)), so phones get the repair
  without a new build.
- **What it can't do**: when a phone's battery saver stops the app completely, as "Force stop" does, Android starts nothing
  again. The route goes on when Wayfare is opened ("Location after reopening"). The phone's battery setting "Unrestricted" for
  Wayfare is there to prevent it.
- **Checks**: `start-without-screen.test.ts` runs the app's own start file without any screen.

## Typing in a panel or a question (27 December 2026)

Panels (`Sheet.tsx`, through `@gorhom/portal`) and questions (Paper's `Portal`) hand on what they show one step late. At
every letter React Native compared the box with the screen's old text and put it back to that, and a step later forward
again. A letter typed in between was lost, and Android started the keyboard anew: "Taxi to the fort" became "Txi to the
fort". On a page the screen's answer comes in the same step, so boxes there were never affected.

- **Measured** with `CHECKS=typing`: "Taxi to the fort" 45 times in a panel and 45 times on a page, 0.15 to 0.3 seconds
  between two letters, a third of them while the phone was busy. Texts that came out right:

  | Test phone | On a page | In a panel, before | In a panel, now |
  | --- | --- | --- | --- |
  | Android 14 | 45 of 45 | [39 of 45](https://github.com/prasadamal/ariyoo-clone/actions/runs/52115207927) | [45 of 45](https://github.com/prasadamal/ariyoo-clone/actions/runs/52118065117) |
  | Android 16 | 45 of 45 | [27 of 45](https://github.com/prasadamal/ariyoo-clone/actions/runs/52115222621) | [45 of 45](https://github.com/prasadamal/ariyoo-clone/actions/runs/52118049568) |

- **Now** the box keeps what is typed into it (`src/ui/typedText.ts`): typed → shown at once, told to the screen → the
  screen says the same: nothing to do | the screen says something of its own (a time that got its colon, a refused sign, a
  title emptied by another label): that is shown | no answer within 100 ms, and the app has nothing left to do: the screen's
  text is shown.
- **Which box where**: `TextInput` on a page, `SheetTextInput` in a `Sheet`, `DialogTextInput` in a `Dialog`. A test fails
  when a plain one is put into a panel or a question.
- **Why it stayed unseen**: the phone test typed a word again when a letter was missing and put that down to the emulator.
  On pages it never had to (0 of 42), in panels in 9 of 30 cases. Every word is typed once now and has to be right.
- **On a busy phone those 100 ms alone were too short (29 December).** A timer goes before drawing that still waits, so the time
  could be up while the screen's answer was among it. The box went back to the text before, and the keyboard wrote on behind it:
  "BenBengaluru", "Taxi to the fortx". Now the app's other work comes first (`requestIdleCallback` in `whenAllIsDone`), and a
  text typed on in the meantime stays. Words that came out right in a panel on a busy Android 10:

  | | Before | Now |
  | --- | --- | --- |
  | `CHECKS=typing` | [34 of 35](https://github.com/prasadamal/ariyoo-clone/actions/runs/52427648893) | [35 of 35](https://github.com/prasadamal/ariyoo-clone/actions/runs/52432070536) |
  | `CHECKS=typing-busy` | [97 of 100](https://github.com/prasadamal/ariyoo-clone/actions/runs/52432236926) | [100 of 100](https://github.com/prasadamal/ariyoo-clone/actions/runs/52437142113), [100 of 100](https://github.com/prasadamal/ariyoo-clone/actions/runs/52440668345), [100 of 100](https://github.com/prasadamal/ariyoo-clone/actions/runs/52441546704) |

  On a page and on a phone that isn't busy every word was right before as well. All right now on
  [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52437570133) and [Android 11](https://github.com/prasadamal/ariyoo-clone/actions/runs/52441717935) too.
- **Checks**: `typed-text.test.ts`, with the real React and the real portal; on the emulator `CHECKS=typing`, and `CHECKS=typing-busy`
  for a fault that comes once in 30 words.

## Pages left on purpose (27 December 2026)

**A blank app.** While a page holds something unsaved, "Discard changes?" is on guard (`useDiscardGuard.ts`), and the page
stack switches off a menu of the title bar that only iPhones have. When the page may go, the guard is switched off, the menu
on again and the page away, all in one moment. On Android, React Native takes pages away first and changes title bars after; a
title bar that is changed when its page has just gone throws an error that ends everything inside the app. The screen stayed
blank until Wayfare was closed and opened again. Nothing was lost.

- **Where**: the cover page, something tapped, then "Cancel"; a moment changed, then deleted after all; a journey deleted while
  a moment on it was half-written. Saving was never affected, nor "Discard" in the question.
- **Before**, with `CHECKS=leaving` ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52149473709),
  [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52149485027)): blank each time, in all three places.
- **After**: never blank ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52156589130),
  [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52161604410)).
- **Now** that menu is off on Android from the start (`src/ui/steadyTitleBar.ts`), so the title bar is the same with the guard on
  and off. `steady-title-bar.test.ts` runs the library's own page stack and compares what its title bars are given.
- **Why it stayed unseen**: no phone check had left a page this way, and Android doesn't count it as a crash. Every phone check
  now looks for the message React Native leaves in the log ("The app never went blank").

**Back on Journeys.** A page that had done its work (a journey deleted, something shared into Wayfare, a widget's button) was
replaced with Journeys: a second one on top of the one already open. Android's Back then showed Journeys once more instead of
leaving the app, one time for each, and all of them stayed in memory. Now such a page goes back to the one it was opened from
(`src/lib/goBack.ts`; `app/quick/[action].tsx` for the widgets). After signing in from inside the app the page is still
replaced: what lies under it may belong to the time before. Checks: `go-back.test.ts`; on the emulator `CHECKS=leaving`:
one page too many before ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52154296763),
[Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52154298873)), right now
([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52156589130), [Android 16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52161604410)).

**The search** (`app/find.tsx`) reads the journal each time it is shown. It read it once, so a moment changed or deleted from a
search result still stood there as before.

## Small and old phones (27 December 2026)

- **A tap while the keyboard is open.** React Native spends the first tap inside a sideways row on closing the keyboard. So the
  journey's pages (Journal, Plan, ...), the days, and the kinds and days in "Add expense" needed two taps while something was
  being written ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52144659256): "Notes" tapped, still on
  Journal). These rows now say `keyboardShouldPersistTaps="handled"`; `small-screens.test.ts` lists the ones that have no text box
  near them. On the emulator: `CHECKS=rows`; one tap is enough now ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52157827761)).
- **A text box in a row that wraps** (`WhenPicker.tsx`). On a phone 360 wide, "When did it happen?" has its times on two lines.
  React Native's layout engine lets a text box that stands directly in such a row grow as high as all its lines together, which
  pushed "Evening" down under the panel's buttons. A plain `View` around the box keeps its height. The rule holds for every text
  box in a row with `flexWrap`. On the emulator: `CHECKS=large-text` with `1.0@720x1280`; it failed on "Evening" before
  ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52149495795)) and passes there now ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52159503944)).
- **The camera on Android 7 to 9.** `expo-image-picker` asks for the storage permission before it opens the camera there, and
  Wayfare leaves that permission out on purpose (`blockedPermissions` in `app.config.ts`), so the camera was refused every time
  ([Android 9](https://github.com/prasadamal/ariyoo-clone/actions/runs/52146111847)). Those phones now go straight to the gallery
  ([Android 9](https://github.com/prasadamal/ariyoo-clone/actions/runs/52160677724); `canOpenCamera` in `photoPicker.ts`, until build 1.1.0), which needs no permission. **From 1.1.0 on they have the camera**: see "Version 1.1.0".
- **Photos from the gallery** were never tried on a phone before: `CHECKS=photos` chooses two in Android's own picker (on Android 7
  to 11 its file browser) and looks for two different pictures in the journal ([Android 9](https://github.com/prasadamal/ariyoo-clone/actions/runs/52160677724),
  [11](https://github.com/prasadamal/ariyoo-clone/actions/runs/52201895833), [14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52164968887), [16](https://github.com/prasadamal/ariyoo-clone/actions/runs/52165571648)). Android 11's
  file browser takes no notice of `input tap`; there the phone's own touch screen is used.
- **The phone check on old versions**: it runs from Android 8 on. Android 9 has no command for a finger's movement point by point, so
  the finger comes through the virtual phone's own touch screen there, with a pause at each place. Without the pauses the
  movement took 0.02 seconds and the introduction stayed on its first page; with them it turns
  8 of 8 times ([Android 9](https://github.com/prasadamal/ariyoo-clone/actions/runs/52201504594)).

## A new version is ready (28 December 2026)

A fix that comes over the air is fetched while Wayfare opens, and until now it ran only from the next start: somebody who had
just installed the app had to close it and open it again. Now one line says "A new version is ready. Restart"
(`NewVersionLine.tsx`), on Journeys and on the sign-in page (a repair of signing in is needed most there).

- **Fetched, then offered.** The phone reports the fix as downloaded → Wayfare asks the server once whether it can run here
  (`newVersion.ts`) → the line shows. Without signal it shows too. A fix that crashed at its start on this phone is never run
  again, yet the phone reports it as downloaded at every start: the server's answer is then `updatePreviouslyFailed`, and
  nothing is offered.
- **Nothing that a restart can't change.** The phone also reports as downloaded a fix made for a build with other native code,
  which it never runs, and the fix that is running already, when the start itself waited for it. Neither is offered.
- **One tap** → "Restarting…" in the page's own colours → Wayfare starts again with the fix, on Journeys. It never restarts by
  itself, and the line is only on pages where nothing can be half-written.
- **Not while a route records or a live link is on:** a restart could miss a position. Looked at when the page comes up and once
  more at the tap. When both have stopped, the line shows.
- **Left open for days**, Wayfare looks for a fix when it comes back to the front, at most once an hour. If it can't get through,
  it asks again the next time.
- **The link that opened the app** is handed over once more by Android after such a restart. It was opened already, so for the
  first ten seconds such a link goes to the start page (`oldLink.ts`, `app/+native-intent.tsx`).
- **If the fix crashes right after the tap**, the next opening drops it and runs the code from before.
- **Checks**: `new-version.test.ts`; on the emulator `CHECKS=new-version` with a test app built by the APK workflow with
  `test_updates`. That app asks a stand-in for Expo's update server on the test machine (`e2e/update-server.mjs`). The
  address is written into that one copy of the Android project, never into `app.config.ts`. With `launch_wait` that app's start
  screen waits for a new version, and `CHECKS=new-version-wait` looks at both together: what arrives in that time runs at once,
  and the line is for the rest.
- **From store build 12** the start screen waits up to ten seconds for a fix (`withLatestFixOnOpen` in `app.config.ts`), so most
  fixes run at the first start and the line is for what comes later.

## One window at a time (28 December 2026)

Android builds the app's window again when the size of the text or of the display changes, or the language, while the app's code
goes on. Wayfare then starts at its first page (`app/index.tsx`), which sends people on.

- **The fault:** two changes right behind each other → Android closes a window that React Native has not started yet ("Trying to
  stop surface that hasn't started yet" in the phone's log) → React Native starts it all the same and never ends it → two
  Wayfares run, one of them seen by nobody. expo-router (57.0.32) keeps the page changes of all windows in one list, and the
  older window took them: the one on the screen stayed on its empty first page, at every later change too, until the app was
  closed. Only a link still opened a page; links don't go through that list.
- **Now** (`src/lib/newestWindow.tsx`, called in `index.js`): every window has a number, and the numbers go up. A newer window is
  there → the app in the older one ends. An older one that starts late shows nothing. Android only; not for the page that sets
  up a home-screen widget, a window of its own beside the app.
- **Checks:** `newest-window.test.ts` shows the fault and the repair with expo-router's own list and React's own timing.
  `CHECKS=text-size` changes text and display size while Wayfare is open, on the sign-in page (`text-size-journeys`: signed in),
  and says how often the bad moment came. Without the repair it left the page empty for good all 25 times (both apps, Android
  14 and 16). With it the page was there 35 of 36 times; the 36th time the app stood still, which is the next point. The
  fairest comparison is `dead_wait: 2@80` on Android 16, six phones for each app: 16 of 480 changes left the older app's page
  empty, none of 480 the repaired one's.
- **Another fault, not ours and not repaired:** now and then the whole app stands still until it is closed. Seen three times in
  more than 1,300 changes, all on Android 16, in the older app (once) and in the repaired one (twice), and only when text and
  display size were changed within a tenth of a second, again and again. React Native closes a window and waits until nobody
  reads its list of windows; the animation library (`react-native-reanimated` 4.5.1) reads that list a second time in the
  middle of its own reading, and waits for the closing. Android's own notes of such a standstill show just that, and it is a
  known fault ([8579](https://github.com/software-mansion/react-native-reanimated/issues/8579)), repaired in 4.6.0. Expo SDK 57
  wants 4.5.1; SDK 58 comes with 4.7.1. The check says "React Native stands still" when it meets it.
- **Not explained:** in 1,140 ordinary changes of the text size in TwoTickets, without that moment, a page went wrong twice,
  both on Android 14: once grey, in the app without the repair; once the page was there but the screen reader could not see it.
- **Before Expo SDK 58:** there the `router` imported from expo-router can end a store build after such a change
  ([expo 51859](https://github.com/expo/expo/issues/51859)). Take a version with that repair, and run `text-size` first.

## The moment box, days, clips and covers (28 December 2026)

From the owner's own phone, five faults of one evening. All of it is JavaScript; the native fingerprint is unchanged.

- **Everything added is in sight** (`MomentComposer.tsx`): photos and clips on top, then the time, the place, the money and the
  voice notes, on as many lines as it takes. It was one row to swipe sideways, and what lay to its right (often the voice note)
  looked as if it had not been added. From the fifth photo on they are a little smaller, so ten are two lines on a small phone.
- **The icon of what is in the moment is in the brand colour,** with its name: photo, voice, place, money, when, mood. The screen
  reader says "selected".
  Since 30 December (the owner's choice among five looks) nothing lies behind such an icon, the mood is a label with × like the rest, and
  the labels begin right beside the photos.
- **The time of a photo** shows in the box, with × for "now". Until then the moment took it without a word, and "Use now" in the
  panel was ignored while a photo had a time of its own. Several photos: the earliest one counts.
- **Morning, Noon, Evening, Night** (`DAY_PARTS`, `dayPartOf` in `whenRules.ts`): the one that fits the time is chosen by itself
  (from 05:00, 12:00, 17:00 and 21:00). Before, it was only for exactly 08:00, 13:00 and 19:00, so a photo's 22:52 showed none.
  A tap on another one sets its time; a tap on the chosen one keeps the exact time.
  All four have a line of their own under the box for the time, on a phone 360 wide too.
- **Only "Day 1" could be chosen,** for two reasons. In the calendar a tap on the first day and "Done" saved a journey of one day
  (`pickedRange`: now it has no end date). And the days above the moments of a journey without an end date were only those with a
  moment (`datePills`: now every day up to today, at most 120). "Other date" in the panel opens a calendar, for days outside the
  journey's dates; it also helps a journey that was saved with one day too few. Ending such a journey (`lastDayOf`) takes today,
  but the last moment's day when that is more than 30 days ago.
- **Video clips are back** (`VIDEO_ENABLED`; `EXPO_PUBLIC_WAYFARE_VIDEO=0` switches them off): "Add photos" asks for the camera (then
  "Take photo" or "Record a clip") or the library, which offers photos and clips. The rules are the old ones: 60 seconds, 150 MB,
  three clips a moment, **on this phone only**, never uploaded and not on the trip link. New: a clip's own time counts as a photo's does
  (`videoTime.ts` reads it from the file's index, a few lines, never the whole clip), and a clip recorded in Wayfare is copied to the
  gallery like its photos, because nothing else keeps a second one. Android's share menu still offers Wayfare for photos and
  text only: that list is native, and a change to it would cut the builds on phones off from updates over the air.
- **A cover can be moved** (`CoverPhoto.tsx`, `movedPoint` in `coverLayout.ts`): drag the photo on the cover page (in a collage each one),
  on "New journey" and on "Edit". Kept in per cent of what lies outside the frame, in `cover_layout.focus` (`{"photo id": [x, y]}`; a gallery
  photo by the name of its file), so it holds for every shape: journey page, tiles, link card, recap. A photo never moved sits near its
  top (`PHOTO_POINT`), not in its middle, where faces were cut off. Older apps ignore `focus`, and drop it when they save the cover again;
  the trip link's page (website, `story_cover`) doesn't use it yet.
- **Choosing a cover in "Edit"** had no effect while a photo or a collage of the journey's own was the cover; now it takes its place
  (`saveGalleryCover`).
- **Checks:** `when-rules`, `day-strip`, `video-time`, `cover-layout` and `camera-old-phones` tests; on a phone `CHECKS=moment-box`
  (a clip of 75 seconds is refused there, with the reason).
- **Tried, 28 and 29 December,** on simulated phones only: the whole check on Android 14 (158 of 158), somebody's first photo and
  voice note there, and `moment-box` on Android 9 (in Indian time), 11 and 15, all with the final app; on Android 16, and on 14 with a
  small screen and with large text, with the app a few small corrections earlier. **Recording a clip** worked on Android 11, 15 and 16
  (Android 7 to 9 went straight to the gallery until 1.1.0). On the simulated Android 14 the phone's own camera app ends when a clip is taken over, so it is not proven there; the check says
  "NOT CHECKED" for it. Still to do: one short clip recorded in the moment box on a real phone.
- **Once more with the typing repair in it,** 29 December: `moment-box` on [Android 10](https://github.com/prasadamal/ariyoo-clone/actions/runs/52447817069)
  passed, without recording (that phone's camera app crashes too). The [whole check on Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/52424665770)
  had 157 of 158: the first tap on Journeys was lost while the tiles moved up ("Small, seen once" in `WHATS_LEFT.md`). The same step
  passed in [a second run](https://github.com/prasadamal/ariyoo-clone/actions/runs/52446505523).

## Photos of several times become several moments (30 December 2026)

Asked for by the owner: photos of 10:30, 10:32, 10:34, 11:30, 11:32, 11:34 and 12:00, chosen together, are three moments. All of it is
JavaScript; the native fingerprint is unchanged.

- **When it asks** (`photoMoments.ts`): a new moment begins after more than 20 minutes without a photo, on another day, or when ten photos or
  three clips are full. Photos of one stop go into the moment box as before, without a question. So do photos for a moment whose time was
  set by hand, and for one that was saved halfway. Photos without a time stay together, last. Up to 30 photos are chosen at once.
- **A page of its own** (`app/trip/sort/[id].tsx`, `SortMoments.tsx`), because panels open over it. States: reading (from the journal, or from the
  phone after a restart) -> sorting (several, or just one) -> saving moment n of m -> left. A failed Save stays on the page with the moments
  that are not saved yet, and says how many are. Back waits while it saves; with changes it asks first.
- **The rules are pure functions** (`momentSort.ts`): move, "a moment of its own", join, leave out, just one moment and back, more photos,
  one saved. A moment without photos stays as long as it has words, a place, money or a voice note. Going to one moment and back loses nothing.
  "Undo" is the sort before the last step, offered only while nothing else has changed.
- **Drag and drop** (`useSortDrag.ts`): a finger holds a photo for 220 ms, a mouse moves it 8 points. Where it lands follows from the heights of the
  rows, which don't change while a photo is held (`dropAt`). Everything a drag does can also be done with taps ("Move to 11:30 am").
- **The floating bar** (`MomentMenuBar.tsx`): mood, photo, voice, place, money and time for the one moment whose + was tapped. A voice note belongs
  to the moment where it was started. Place and time use the moment box's own panels (`PlaceSheet`, `WhenSheet`), the recorder is shared too
  (`useVoiceNote`). Trip Partners see no money, the everyday journal no time.
- **Between the two pages** (`sortDesk.ts`): the journal lays the sort down in memory and on the phone (`wayfare_moment_sort_v1_<journey>`), opens the
  page, and hears on the way back what was saved. What was in the moment box goes with its photos, and the box is emptied the moment
  that one is saved. Cancel leaves the box as it was.
- **Saving** (`storeMoment.ts`): each moment's files are copied first, then its entry, media and expense are written with ids that were fixed when the
  photos were sorted. A second try, also after Android closed the app halfway, writes the same moment and not another one.
- **Checks:** `moment-sort` and `sort-moments-page` tests; browser flows `sorting` and `sorting-computer`; on a phone `CHECKS=sorting`.

## The cover in "Edit", and cropping (30 December 2026)

Asked for by the owner. Android and web alike; all of it is JavaScript, and the native fingerprint is unchanged.

- **"Edit" shows the cover as it is** (`CoverPicker.tsx`, `ownCoverPictures`): the photo from the gallery, or the journey's own photo or collage. It
  showed the drawing with "tap to use your own" unless the cover came from the gallery. Now the drawing is only there while the journey has no photo.
- **Change** asks "From this journey's photos" (the cover page, which saves by itself) or "From your gallery" (saved with the form). Coming back from
  the cover page the form takes over the new cover and keeps everything else as typed (`cover.key`). Without own photos it goes straight to the gallery.
- **Crop** (`PhotoCrop.tsx`) in "Edit", on the cover page and on "New journey": the whole photo, dark outside a frame with the cover's shape. One finger
  moves it, two fingers or the bar make it up to three times as large; a collage one photo after the other. Open → moved / larger → Done
  (the form has it; saved with Save) / Cancel (nothing changed) / Start over. The photo itself is never cut.
- **Kept** as a third number in `cover_layout.focus` (`[x, y, zoom]`, only when larger; tenths of a per cent): it holds for every shape, like the place
  (`zoomedPoint`, `photoPlace`, `CoverPhoto.tsx`). No change to the database (its limit of 1,024 bytes still fits five photos). Older versions read the first two
  numbers. A cover that was never chosen stays "auto" when it is cropped (`saveCoverPoints`): its shared page still shows the collage.
- **A cover from the gallery** is kept up to 2,048 px wide or high (1,400 before), so it is sharp when cropped.
- **Checks:** `cover-layout`, `go-back` and `ready-photo` tests; browser flows `cover`, `photos-broken`, `photos-upright` and `sorting`. Not tried on a phone yet.

## Limits, loading marks and photos from the cloud (31 December 2026)

A look through everything built in the last days. The native fingerprint is unchanged; nothing changed on the server.

- **A photo that is only in the cloud** (`usePictureLoad.ts`, `MediaThumb.tsx`, `useEntryPictures.ts`): its place at once → a wheel after 300 ms → the photo /
  a crossed-out picture → tried again when the signal or the app comes back, when another photo gets through (2 s later at the earliest), or with "Try again" in full
  screen. Before, a photo on its way and one that never came were both an empty grey box, and one bad answer left it empty until the app was restarted.
- **The same photo is downloaded once** (`cloudPicture.ts`): every pass from the server is another address, so each opening downloaded all of a trip's
  photos again. Phones now keep a photo by its place in the cloud; a browser keeps the 300 newest (`wayfare-seen-photos` in `public/sw.js`, without
  their passes). They go with the journals (`seenPictures.ts`, `wipeDevice.ts`). A page asks for all its passes in one question (`inOneQuestion`), not one per photo.
- **A cover** whose photos can't be loaded is the drawn one, not a grey box. A collage's photos are looked up side by side.
- **What a moment holds** (`momentLimits.ts`): 10 photos and clips together, at most 3 of them clips. The same rule for the moment box, a moment already
  there (it counted from zero each time: six clips were possible), sorted moments, a partner's own, and photos sent to Wayfare. What stays out is said, with
  the reason. A moment from before with more keeps them all. A diary page takes 30 photos, ten at a time.
- **Clips** (`photoPicker.ts`, `videoRules.ts`): picked → length, size (looked up when the phone doesn't tell) and free room checked → kept / refused with the
  reason. A refused one that was just recorded goes to the gallery first, so it isn't lost; its copy goes only after that. A browser no longer copies a clip before refusing it. Limits as
  before: 60 seconds, 150 MB, 3 per moment; new: 200 MB of the phone stay free.
- **Adding photos to a moment that is there:** waiting for the phone → "Adding 2 of 5…" on its tile → done / "2 of 5 added" with what stopped it. The diary's photo button shows a
  wheel meanwhile, and so do the cover, the crop page and a new post ("Sharing photo 2 of 5…"). A post that fails takes back the photos it had already uploaded.
- **Speed on Android:** the phone hands photos over as they are, instead of saving each anew first; Wayfare opens each at the size it needs
  (`openedSmall` in `upload.ts`) and falls back to the way before. Two at a time, stored in their order (`inOrder.ts`).
- **Copies that nobody needs** are swept on phones too, not only in a browser.
- **What every screen looks like** at 320, 360, 390 and 480 points, light, dark and on a computer. Found and repaired:
  in a browser no button had the touch area beside it that a phone gives it (`hitSlop` is left out there; `src/web/pressable.tsx`); text that gets smaller
  until it fits was cut off instead, also sums of money (`FitText`); on a computer a menu opened beside the page (`Menu.web.tsx`); an emergency number was
  cut off on a narrow phone; the open tab could be out of sight (`TabStrip`); long names were broken in the middle (`fitWords.ts`); stamps on the dark
  passport and orange words on white could hardly be read (`secondaryText`); switches in Settings were read out twice.
- **Exchange rates never hold up a page** (`lib/currency.ts`, `ui/useRates.ts`): the Journeys page and the lists of journeys waited for newer rates once
  every 12 hours before they showed anything, up to 24 seconds on a weak signal. Now `ratesNow()` gives the kept rates at once, asks for newer ones beside
  it (one question at a time, a minute's rest after a failure) and `onRates` tells the pages. Journeys can be looked at twice at once (coming back, a
  finished sync): an older look never replaces a newer one. The converter, search and the profile say that they are still loading instead of "none" or 0.
- **Checks:** `cloud-picture`, `moment-limits`, `picked-clips`, `fits-the-page`, `rates-source` and `ready-photo` tests; browser flows `cloud-photos`,
  `limits`, `narrow` and `weak-signal`.

## The owner's own notifications (31 December 2026)

Words written in the admin console go to every phone and browser with "News from Wayfare" on. Meant to be rare.

- **Signing up** (`notifications.ts`, `webPush.web.ts`): unset → offered under an announcement in the app, or switched on in Settings → the phone's or
  browser's own question → on (token kept by `register_push_token`) / off. It needs an account. After a yes or no it is offered no more. A browser's
  address is `webpush:` and its keys; the server's public key comes from the function (`{ action: 'key' }`), and a changed key signs the browser up anew.
- **A send** (`push_announcements`, `supabase/functions/announce`): written → to the admin's own devices (`test`) → `sending` → `sent` / `failed` →
  the same words to everyone, within a day, after the page showed the number of people. The database holds the rules (`admin_push_note`), so
  no page and no second tap can pass them: admins only; tried first; the number is still the one confirmed; the same words once (a unique
  index). A try-out that Google refused for a missing key opens nothing.
- **Never twice:** `_push_start` hands out the addresses for a noted send once. A send that stops half way stays `sending` and is never repeated; only
  one that surely reached nobody (`failed`) may go again.
- **Afterwards:** Expo's receipts say whether Google or Apple took it; the page asks after 3, 6 and 15 seconds, and later by a button. Addresses that no
  longer exist are deleted. The table keeps the words and the counts, never who got it.
- **Not the same as** reminders (planned on the phone itself) or crew and social updates (`supabase/functions/push`, switched off).

## Wayfare in the browser (29 December 2026)

`ariyoo.app/wayfare/app`: the same app, exported for the web (`apps/wayfare-mobile/WEB.md`). Flows, storage keys, tables and server
rules are the phone's; only what stands under them differs. The native fingerprint is unchanged.

- **The diary's database** (`src/web/keptVfs.js`, `journalWorker.js`): call → changed in memory → the changed pages written to IndexedDB in one
  piece → answered. Nothing is "saved" before it is kept. A save that fails (storage full) → error to the caller, and the
  change waits for the next save.
- **Photos for a moment** (`readyPhotos.ts`, `readyFile.web.ts`; 30 December 2026): chosen → on the page at once, with the time each was taken →
  made smaller in the background, two at a time (`comesLater` in `fileSystem.ts`) → ready, or broken. The tile shows a wheel, the small picture or
  a broken picture; Save waits for the photos of the moment it is storing. A broken one stops only its own moment: the message says to tap it
  and leave it out, also when it is the last one. A page reloaded halfway loses what was not made yet, and shows those as broken.
  Each is made in a worker beside the page (`besidePage.ts`, `public/photo-worker.js`): asked → photo and tile / this photo not → done on the page /
  never here (no worker, no turning upright, no answer in 30 s) → all on the page. Idle for 10 s: the worker goes.
  Measured with 30 photos of 12 megapixels in 6 moments, in Chrome with the page slowed down four times: the sorted page after 1.1 s (4.3 before),
  Save 1.6 s, or 3.7 s when tapped at once (21.7 before), 5.7 MB kept (62 before). A real phone's worker is slower than that computer's. While the phone itself still hands the photos over (many, or from iCloud), the moment box says so.
- **Copies that nobody needs** (`sweepOldCopies` in `mediaTidy.ts`): full-size originals in the browser's cache, older than a day and not part
  of an unsaved moment, are removed at the start. Before, they stayed for good.
- **Closing a page** (`goBackOrHome`, `goBackOrJourney` in `goBack.ts`): a page that was refreshed or opened from its link has nothing behind it.
  Save saved there, and the page stayed as if it hadn't; now the journey (or Journeys) opens.
- **Two windows** (`openWindows.ts`): only / newer window opened → this one stops and says so → "Use Wayfare here" → the other one stops. The
  worker refuses writes from an older window, so neither can overwrite the other.
- **Files** (`fileSystem.ts`, `public/sw.js`): picked → copied into the browser's store at once → used by address → removed with its moment. The
  website itself doesn't have these addresses; without the offline helper (private windows) they are read directly.
- **Route and live link** (`location.ts`, `taskManager.ts`): stopped → recording while visible (the screen is kept on) → hidden: a pause, nothing recorded →
  visible again: goes on by itself. Said before the start (`ONLY_WHILE_OPEN`).
- **News from Wayfare** (`webPush.web.ts`, `public/sw.js`): Web Push, in Safari on an iPhone only from the Home Screen. See the next section.
- **Check-in timer** (`notifications.ts`): set → rings in the page, with a system notification where the browser has them and the person said yes.
  The timer never waits for that question. Closed page: nothing rings, and the screen says so.
- **App lock** (`localAuthentication.ts`): off → passkey made on this device → on; opening → asked → open / stays locked. No passkey possible → it says to set a screen lock first.
- **Updates** (`updates.ts`, `public/register-sw.js`): new version stored → "Restart" offered → used at the next opening otherwise. Never by itself.
- **Pull to refresh** (`PullToRefresh.web.tsx`): idle → pulling (at the top, one finger, downwards) → far enough: refresh / let go before: nothing. A swipe
  sideways or something that moves by itself under the finger ends it.
- **Menus** (`src/ui/Menu.web.tsx`): never opened: only the button is there → opened → closed: the button gets the focus. Paper's own menu also took the focus
  a quarter of a second after its page opened, from whoever was typing already. Found by the flow `early`.
- **Before journals are removed** (`keepFiles.web.ts`): clips and covers that are only here → share sheet, or downloads on a computer → counted. Put away →
  0 saved, and nothing is removed.
- **Checks:** `scripts/web-smoke.mjs`, its flows against a made-up server, in the engines of Safari, Chrome and Firefox
  (`.github/workflows/wayfare-web.yml`), and the unit tests in `src/web/__tests__`. **Not tried on a real iPhone.**

## Version 1.1.0: what needed a store build (January 2027)

All of this is in the native part, so no update over the air brings it to build 16 and older; those keep working as they are.

- **Smaller clips** (`modules/wayfare-clip` with Google's Media3 Transformer, `clipShrink.ts`, `videoRules.ts`): a moment is saved with the clip as it
  came → a little later, with Wayfare in sight, one clip at a time: looked at → already small: left alone / too many bits: a copy in the cache
  (at most 1080 lines, about 45 MB a minute, H.264) → checked (much smaller, as long, as large in shape, the clip still there, journals not being removed) →
  put in the clip's place under the same name, in one step. Anything else: the copy is thrown away and the clip stays as it is. Off the screen: it waits for the next time
  Wayfare is opened. Transformer has a thread of its own, and whatever goes wrong on it, also a missing class, is a failed try and never closes the app. As a precaution
  a phone whose video part gives nothing back for three quarters of a minute is not waited for (`giveUpWhenStuck`): a failed try, and no other until
  Wayfare starts again. Each try is noted before it begins and ends after three, so a clip that closes the app can't do so for ever. "Remove journals from
  this phone" stops it first and waits for it (at most 7 seconds). Where this exists a clip may have 500 MB instead of 150 (a minute in 4K); `.mov` from an
  iPhone, browsers and older builds keep 150. Only how many tries each clip had is kept (`wayfare_clip_shrink_v1`), and it goes with the journals.
- **Shared clips**: videos are in Android's share menu for Wayfare again (`features.ts`), with the rules of the moment box.
- **A photo that comes without its type, name or size** (`patches/expo-share-intent+8.0.1.patch`): its type is worked out from its name, then from its first bytes, then from
  what the share says. Before, such a share led nowhere.
- **The clock set back during a route** (`patches/expo-location+57.0.24.patch`): positions are put in order by the time since the phone started,
  which nobody can set. `expo-location` comes ready-made, so `expo.autolinking.android.buildFromSource` in `package.json` has it compiled with the repair.
- **The camera on Android 7 to 9** (`withCameraOnOldPhones`): the storage permission its library wants is named for those versions only (`maxSdkVersion` 28). Newer phones are
  never asked, and reading the gallery stays out for all.
- **R8 may make the code faster** (`withOptimizedCode`): Google's list of rules that allows it, in place of the one in Expo's template. R8 then takes Expo's mark
  `expo.modules.kotlin.records.Field` for unused and throws it away, and every call that hands a set of options to a native part fails, in silence: the route, the icon's
  shortcuts, "Restart". `R8_RULES` keeps the mark. Expo has the same rule from `expo-modules-core` 58.2.4 on; then it can go. R8 also merged small classes of the
  Transformer. A field for a `LogSessionId` (Android 12) then held anything, and where it was read the app asked for that class, even when the field was empty:
  `NoClassDefFoundError` on Android 11 and older, seen on Android 9. `R8_RULES` leaves the Transformer's classes unmerged.
- **Saving a clip waits at most eight seconds for its still picture** (`atMost.ts`, `video.ts`): a phone that is slow at reading it goes on by itself, and the tile
  shows the plain play badge until the picture is there.
- **The newest Expo 57** (57.0.34). MapLibre stays at 11.5.1 on purpose.
- **Patches are applied by `npm ci`** (`postinstall`, `--error-on-fail`): a new version of one of those libraries stops the build until its patch is looked at again.
- **Seen on phones on 2 January 2027:** a shared 13.7 MB clip is saved and becomes 5.3 MB in ten to fifteen seconds
  ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53284648851), [16](https://github.com/prasadamal/ariyoo-clone/actions/runs/53284660945); the one step that
  failed in both was the test's own: it read the clip's sides without the note that turns it). A route goes on after the clock is set back
  ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53279929679)), and the start screen takes a new version in
  ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53281295387)).
- **Opened from outside** (shortcuts, widget buttons, shares, notifications; fresh, used, and right after Android closed the app): every step passes
  ([Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53295407371); its one failure was a journey that the check made twice). On all of them the newest
  app, after R8. The full list on [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53281965354) had five failures and all were the check's own: it
  expected the diary where a journey is on the road, and read a clip's sides wrongly.
- **The full list on [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53289480905)**, with everything but the last repair of the clips: 156 steps passed, 9 failed, none of them the app's. Five needed a second
  account while the server had no free place (they passed in the full run before it), four held on to an old, wrong expectation (right in the "opened from outside" run above). Signing
  in, repeated on the same app: [all 12 pass](https://github.com/prasadamal/ariyoo-clone/actions/runs/53301872292).
- **With the last repair of the clips** (R8 leaves the Transformer alone; no error on its thread closes the app): on [Android 9](https://github.com/prasadamal/ariyoo-clone/actions/runs/53303490629) a clip of
  13.75 MB becomes 5.45 MB in 20 seconds, where the app closed before. Also on Android 9: the [introduction](https://github.com/prasadamal/ariyoo-clone/actions/runs/53303507112) and
  [very large text](https://github.com/prasadamal/ariyoo-clone/actions/runs/53303524116). **Not repeated with this last app:** everything that needs an account on Android 14 and 16. Five accounts that earlier checks left behind
  take up all the places there are for tests, until the owner has them deleted.
- **A clip on its side on a virtual phone with Android 9** isn't Wayfare's doing. An upright clip, from a phone's camera as from the Transformer, is stored lying down with a note "turn
  me". That phone forgets the note when the player gets its surface after the clip was opened: a bare Media3 player does the same there, also with a clip made by ffmpeg
  ([9](https://github.com/prasadamal/ariyoo-clone/actions/runs/53308201092)), while [Android 14](https://github.com/prasadamal/ariyoo-clone/actions/runs/53308220492) shows all of them upright. Not seen on a real phone; worth a look on an old one. If it happens there, have the
  player get the clip after its view, or make smaller copies upright (`Transformer.Builder.setPortraitEncodingEnabled`, which fewer phones can do).
- **Sharing in a test never comes from root:** Android lets root hand over no right to read a file, and Wayfare then says "Could not save it", rightly.
- **Checks:** `clip-shrink`, `video-rules`, `native-build` and `camera-old-phones` tests; on the emulator `CHECKS=photos` (the camera on Android 8 and 9, a photo without a type, a big clip
  made smaller), `clock-route`, `moment-box`, and all of them after R8. `new-version-wait` belongs to an app made with `test_updates` alone: its start screen takes a new
  version itself, as Wayfare's own does since build 12; `new-version` needs `launch_wait` 0.

## Control: the owner's page for both apps (January 2027)

`apps/corporate-web/control` (ariyoo.app/control/, plain modules, no build), `supabase/migrations/20270103090000_admin_app.sql`,
`supabase/functions/remove-account`; TwoTickets' half is `server/routes/adminApp.js` in `prasadamal/letterboxd-dating-app`.

- **Who gets in** (`js/cloud.js`, `js/app.js`): nobody → signed in with Google, as in Wayfare → `is_admin()` says yes → the page / says no →
  "Not for this account". The page decides nothing: every function here and every route there asks `admin_users` itself. TwoTickets' server gets the
  same pass and asks Wayfare's database; an account with a password instead of Google gets in nowhere there. The pass goes with the tab, or stays on the device if that was ticked.
- **The pass runs out** (after an hour): one renewal for all that wait, then each request once more / refused → the sign-in. A server that doesn't know the
  page yet says so in its own part; the other app's part works.
- **Every button** (`once` in `js/ui.js`): idle → working (a second tap does nothing) → done, or idle again with the server's words. A form keeps what was typed
  when saving fails and asks before it is left. Nothing is repeated by itself.
- **Somebody** (`admin_person*`): looked at (written in the log) → changed / picture off / links stopped / signed out / suspended ↔ lifted → deleted. Numbers only: no
  journey, moment, photo or place is readable here.
- **Deleting an account** (`admin_person_remove_start`, then `remove-account`): the username typed → written in the log and suspended → files of the account
  removed, all folders, in rounds → the account. Files that can't be removed stop it before the account, so it can be started again. Admins can't be deleted.
- **A report** (`admin_reports_full`, `admin_hide_reported`): open → done / nothing wrong → open again. The reported words can be hidden and shown again.
- **The log** (`admin_log`): only added to, by the database's functions, never by the page. It names people by id and fields by name, not what was in them.
- **Checks:** `supabase/tests/test_zz_admin_app.sql`, `remove-account.test.ts`, `apps/corporate-web/tests/control.mjs` (every screen and button against made-up servers, in
  the engines of Chrome, Firefox and Safari).
