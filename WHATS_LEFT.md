# What's left: the Ariyoo website and Wayfare

TwoTickets has its own list: `WHATS_LEFT.md` in `prasadamal/letterboxd-dating-app`.

## Control: one page for the owner, for both apps (2 January 2027)

**Live** with the merge of 2 January 2027. https://ariyoo.app/control/ shows a sign-in and nothing else to anybody but the owner. It opens with Google only.

- **On it:** search for a person or a film in both apps at once; everything about a person that the privacy pages allow; change a profile, take a picture off,
  suspend, sign out everywhere, delete; reports of both apps in one list, the most urgent first; add, correct, hide or join films; choose a poster from
  TMDB or OMDb; change the day's ten, today and six days ahead; notifications, feedback, numbers, and a log of all that was done.
- **What stays closed, also to the owner:** journeys, photos and places in Wayfare, and chats in TwoTickets except the one of a reported pair.
- **How it went live:** the database scripts `20270103090000_admin_app.sql` (one in each repository), TwoTickets' server, Wayfare's function
  `remove-account`, then this page with new copies of both web versions.
- **Still to do:** the two older pages (`/wayfare/admin/`, `/twotickets-admin/`) stay until this one has proved itself. A code from an authenticator app as a
  second step at the sign-in is worth adding.

## Wayfare: dates by themselves, and the order of moments (2 January 2027)

A journey needs no dates: the first photos and moments set them, and more of them move them. A journey that is over opens with its first day, one that
goes on with the newest, and an order somebody chose stays. In the browser with the merge of 2 January 2027, on Android phones over the air after it;
nothing native changed.

## Your own notifications, Wayfare and TwoTickets (31 December 2026)

Write a title and a message in the admin page, send it to your own phone, look once more, then send it to everyone. The server insists on that
order, and the same words never go to everyone twice. How it works: "The owner's own notifications" in `docs/state-machines/WAYFARE.md`.

- **Who gets it:** people who switch on "News from Wayfare" in Settings. It is offered once, under a message from you inside the app. Nobody has it on yet.
  iPhones get it with Wayfare on the Home Screen.
- **Admin page:** now https://ariyoo.app/wayfare/admin/, also with Google. The old address forwards there.
- **Live** with the merge of 31 December 2026: the databases and the function `announce` were updated first, then this merge with a new copy of
  the web version, then the quick update for Android phones. Nothing native changed.
- **For the owner:** tick **Developer communications** at "Device or other IDs" in Play's Data
  safety, for both apps, before the first message to everyone; if the page says that Google refused it, add the Firebase key on expo.dev
  (`apps/wayfare-mobile/store/EAS_SECRETS.md`, part 3).
- **Not tried yet:** a notification on a real phone.

## Wayfare: a tidier journey page (31 December 2026)

The founder's choice from the mockup: the cover reaches to the top with round buttons on it, the days stand from the newest on and say how
many moments each has, and the money line says plainly how much is spent.

- **In the browser** with the merge of 31 December 2026, and then on Android phones over the air; nothing native changed.
- **Tested** in the engines of Chrome, Safari and Firefox and on simulated Android phones, also with very large text.
- **Still to do:** look at a journey on a real phone.

## Wayfare: the check of 31 December 2026

- **Limits, said in plain words:** 10 photos and clips in a moment, 3 clips at most, a clip up to 60 seconds and 150 MB, 5 voice notes of up to
  8 minutes. Photos are made smaller everywhere before they are kept or sent.
- **Quicker:** the Journeys page no longer waits for exchange rates (up to 24 seconds on a weak signal, once every 12 hours). A photo from the
  cloud is downloaded once and then kept, also in the browser.
  The first opening in a browser downloads less code: 1,303 KB instead of 1,396 (only the icons that are used).
- **Something that loads says so,** and a photo that can't be loaded says that and is tried again.
- **Design:** small buttons are easier to hit in the browser, sums and names get smaller instead of being cut off, menus open at their button on a computer.
- **In the browser** since the merge of 31 December 2026. Android phones get it over the air since the same day; nothing native changed.
- **Still to do:** try a few photos and a clip in a moment on a real Android phone and on a real iPhone.
- **For the owner to decide:** how much room one person may use in the cloud (needs a change of the live database); making clips smaller on Android
  (needs a new store build).

## TwoTickets in the browser: a new copy (31 December 2026)

One line says when there is a new version, a long chat opens at its newest message, film stamps are there, and the first opening downloads
less code. A second copy the same day: opened from an iPhone's Home Screen it fills the whole screen, the poster on Today is bigger, and the
film personality can be shared as a picture. The whole list: the first entries of `CHANGELOG.md` in `prasadamal/letterboxd-dating-app`.

- **Live** with the merges of 31 December 2026; its server was updated first.
- **Still to do:** look at Today on a real iPhone, opened from the Home Screen: the menu bar has to stand at the bottom.

## Wayfare: many photos faster, the cover in "Edit", and cropping (30 December 2026)

- **In the browser, many photos at once** no longer hold everything up: they are prepared in the background, and Save has nothing left to copy.
  30 large photos in 6 moments: saving took 22 seconds in a test, now 2 to 4. How long the iPhone takes to hand photos over (from iCloud above all) is
  the iPhone's own; the moment box now says that it is waiting for them.
- **"Edit journey" shows the cover the journey has,** with Crop and Change. Cropping also works for a collage and on "New journey".
- **Live since 30 December 2026,** in the browser and on Android phones (over the air). A phone has it when the last line of Settings begins with
  "Wayfare 1.0.0+01a2c857"; it takes two starts of the app. The quicker photos are for the browser; the cover and cropping are for both.
- **Still to do:** try both on a real iPhone, with photos from iCloud, and cropping on a real Android phone.

## Photos of several times become several moments (30 December 2026)

Choose photos of a whole day at once, and Wayfare sorts them into moments (a new one after 20 minutes without a photo). Photos can be dragged
from one moment to another, each moment has its own mood, place, money and voice notes, or all of it stays one moment. The moment box
has the look the owner chose. How it works: "Photos of several times become several moments" in `docs/state-machines/WAYFARE.md`.

- **Live in the browser and on Android phones since 30 December 2026** (over the air). A phone has it when the last line of Settings begins
  with "Wayfare 1.0.0+01a2c735"; it takes two starts of the app.
- **Still to do:** try it on a real phone with real photos.

## Automatic places, and many more places for a journey

- **Automatic places: live in the browser since 30 December 2026.** During a journey a moment gets its place by itself (Settings has the
  switch). Android phones have it since the same day, over the air.
- **Places to go to:** "Going to" now knows every country, India's states and about 1,900 places around the world, not only the 48
  with a guide. The place's currency comes with it, and "Places visited" and the passport count it. Live in the
  browser and on Android phones since 30 December 2026. A phone has both when the last line of Settings begins with
  "Wayfare 1.0.0+01a2c5f2"; it takes two starts of the app.
- **Found and repaired on 30 December 2026** (on phones with "Wayfare 1.0.0+01a2c735"): on Android the keyboard closed by itself while a moment was being typed (9 of
  10 times in a check made for it), and Back then left Wayfare. A place that comes by itself asked Android for permission each time, also when
  it was allowed. With the repair: 0 of 18 times, and the place still comes.
- **Still to do:** try both on a real phone.

## Trip Partners in Wayfare: live since 30 December 2026

Friends add their own moments to a trip, from their own Wayfare. The live database has all three changes
(`20261229120000_trip_partners.sql`, `20261229130000_trip_partners_on.sql`, `20261229140000_trip_partners_corrections.sql`). What a full test
found and repaired: "Trip Partners: what a full test found" in `docs/state-machines/WAYFARE.md`.

Android phones (builds 8 to 11) and the web version have the app side since the same day. A phone has it when the last line of Settings
begins with "Wayfare 1.0.0+01a2c502"; it takes two starts of the app.

**Still to do:** two real phones with two real accounts: invite, accept, add a moment with a photo, take it out again.

## Wayfare and TwoTickets in the browser: live since 29 December 2026

- **Wayfare at ariyoo.app/wayfare/app,** new, for iPhones and computers: journal, photos, clips, voice notes, plans, costs, packing, map
  and route, backup, trip links, SOS, app lock, also without signal and from the Home Screen. The same accounts and the same backup as
  on Android. How it is made and what a website can't do: `apps/wayfare-mobile/WEB.md`.
- **TwoTickets at ariyoo.app/twotickets,** a new copy: notifications also on an iPhone's Home Screen, pull to refresh, questions in the
  app's own look, and everything Android has got since 26 December (`CHANGELOG.md` there).
- **Still to do by the owner, once, in Supabase, project wayfare, Authentication, URL Configuration:** three addresses for the links in Wayfare's emails (`WEB.md`, "Settings
  outside the code"). Google sign-in works without them.
- **Still to do on a real iPhone:** both on the Home Screen; the camera, a voice note, Face ID, a short route and a backup that comes back in Wayfare;
  a notification in TwoTickets.
- **After the owner's try on an iPhone, 30 December:** photos can be swiped in full screen, "Photo" opens the iPhone's own menu without a question before it,
  and Trip Partners is in the journey's ⋯ menu. The menu row comes to Android with the next over-the-air update.
- **Also for Android, over the air:** in the moment box the words under the icons (Photo, Place, ...) can be tapped too, not only the icons.

## The final audit of 26 December 2026: live since 27 and 28 December

- **Wayfare's database:** `supabase/migrations/20261226150000_feedback_forgets_deleted_accounts.sql` and
  `20261226170000_security_round2.sql` ran on 27 December. They deleted nothing and fit every version on phones.
- **The website, with TwoTickets' web version,** updated itself with the merge on 27 December, the date in both privacy
  policies.
- **Wayfare's phones** (builds 8 to 11) get the corrections over the air (`.eas/workflows/wayfare-ota.yml`, from `main`):
  the first ones since 27 December, the fourteen below since 28 December. A phone has all of them when the last line of
  Settings begins with "Wayfare 1.0.0+01a2ba56".
- **Found while testing it, 27 December.** Fourteen repairs, live since 28 December:
  - *A blank app.* Choose another cover picture and tap "Cancel", delete a moment you were just changing, or delete a journey
    with a half-written moment on it: the whole app went blank until it was closed and opened again. Nothing was lost. Now the
    page just closes ("Pages left on purpose" in `docs/state-machines/WAYFARE.md`).
  - *A dead connection.* After a tunnel or a stretch without signal the phone can be online while the connection Wayfare
    has open is dead, and nobody says so. Wayfare then goes on sending into it for a quarter of an hour and longer: the
    backup waits, and a live link that was stopped still shows its last place. With the repair ("A connection that dies
    without a word", in the same paper) a stopped link ended after 28 seconds on a test phone; without
    it, not within 20 minutes. TwoTickets has the same repair, for its next Play build.
  - *A refused call.* Now and then Android refuses a call to the diary on the phone, a fault in Expo's library. The Route
    page then said "No route yet" over a recorded route until it asked again, and what was being saved could be lost.
    With the repair Wayfare makes such a call again at once ("A call to the diary that Android refuses", in the same
    paper). Provoked on test phones, 3 of 48,000 writes were lost without it, and none with it.
  - *Ended by Android during a route.* When Android ends Wayfare off the screen, for example because the phone runs short
    of memory, it starts the app again by itself for the next position, but without any screen. Wayfare didn't take
    positions in then: the route got a hole, and a live link stood still until somebody opened the app. With the repair
    both go on ("A start without any screen", in the same paper). It can't help when a phone's battery saver stops the
    app completely; the phone's battery setting "Unrestricted" for Wayfare is there for that.
  - *Lost letters.* Whoever types quickly in a panel (a note, a plan, an expense, a moment's place or time) or in a question
    can lose a letter: "Taxi to the fort" became "Txi to the fort". On a test phone with Android 16 that happened in 18 of
    45 texts. With the repair ("Typing in a panel or a question", in the same paper) every text was right. Boxes on a
    normal page were never affected, and TwoTickets isn't either.
  - *A flight in a route,* a small one. The distance of a route leaves out a flight, but the drawing of the heights under it
    didn't ("10.0 km" above, "2016.5 km" under it), and landing higher up counted as a climb: 3,000 m after a flight from
    Delhi to Leh, enough for the badge "Climber". Now a flight is neither distance nor a climb.
  - *Heights below the sea.* Android counts a height from a mathematical globe, not from the sea, and around South India the
    sea lies almost 100 m below that globe: a route along a beach in Kochi stood at −95 m, and a pass in Ladakh 25 m too
    low. Now every new position is corrected ("Heights above the sea", in the same paper). Routes recorded before keep
    their old heights.
  - *A route that stays empty.* Android's question for the location also offers "Approximate", a kilometre or two off. No
    route can be drawn from that, but Wayfare said "Recording" anyway. Now it doesn't start, and says why and what to do
    ("The exact location for a route", in the same paper).
  - *A long voice note.* A phone lets an app listen only while it is on the screen, and the screen goes dark by itself, after
    half a minute on most phones. Nobody touches the phone while speaking, so a long voice note had a hole, and Wayfare
    didn't say so. Left for another app, the whole recording was gone if Android ended Wayfare meanwhile. Now the screen
    stays on while somebody speaks or listens, and leaving the app keeps what was said ("A voice note and the screen", in
    the same paper).
  - *One tap too few.* While something was being written, the first tap on another page of the journey (Plan, Money, ...), on a
    day, or on the kind of an expense only closed the keyboard. Now one tap is enough.
  - *A time out of reach.* On phones with a narrow screen (360 wide, a common size), "Evening" lay under the buttons
    in "When did it happen?". Now it has its own place.
  - *The camera on Android 7 to 9* never opened: the ready-made part Wayfare uses wants a permission there that Wayfare leaves
    out on purpose. Those phones now go straight to the gallery. **The next Play build can bring the camera back** (the
    permission with `maxSdkVersion` 28). It changes the native part, so builds 8 to 11 get no more updates over the air from then on.
  - *Small ones:* with the phone's largest text the first pages, some buttons and the words on shared pictures were cut off or
    lay on top of each other. Android's Back on Journeys showed Journeys once more, for every journey deleted before, instead
    of leaving the app. And the search still showed what had just been deleted from it. (The last three points: "Small and old
    phones", "Very large text" and "Pages left on purpose", in the same paper.)
  - *Tried:* the app with all fourteen went through the whole phone check on Android 14 and 16 (158 of 158 each), and each
    repair has its own check there. Older phones have been tried too: Android 9 (photos) and 11 (the whole check, and photos).
  - *Arrived:* five test phones fetched update 01a2ba56 over the air on 28 December and passed: [leaving a
    page](https://github.com/prasadamal/ariyoo-clone/actions/runs/52204991919), [typing](https://github.com/prasadamal/ariyoo-clone/actions/runs/52205003218),
    [a long voice note](https://github.com/prasadamal/ariyoo-clone/actions/runs/52205015594), [a route after Android ended the
    app](https://github.com/prasadamal/ariyoo-clone/actions/runs/52205029660) and [a dead
    connection](https://github.com/prasadamal/ariyoo-clone/actions/runs/52205043328).
- **"A new version is ready. Restart":** until now a correction sent over the air ran only after Wayfare had been closed and
  opened again. In build 12 the start screen waits up to ten seconds for one, and for what comes later one line on
  Journeys and on the sign-in page says that it is there, and one tap restarts into it. Never by itself, and not while a
  route records or a live link is on ("A new version is ready", in the same paper).
  A Play build has everything that was in `main` when it was built: merge first, build last.
- **Wayfare could come back as an empty page** until it was closed: after text and display size were changed almost at the same
  moment (Android 14 and 16). Found while the line above was tried, and repaired with it ("One window at a time", in the same paper).
  It is JavaScript only, so it can also go over the air. A much rarer standstill at such a moment is a known fault of the
  animation library; its repair comes with Expo SDK 58 (same paper).
- **Cleaned up:** the pictures left behind by an account deleted on 23 December, and the old deletion program
  (`delete-account`, an Edge Function the app never used in a store build). It is an empty shell now; to remove its name
  too: Supabase, project wayfare, Edge Functions, `delete-account`, Delete.

- **Live since 29 December, over the air:** what the owner found on their own phone. The moment box shows everything that was added, with
  its icons in colour; days without an end date; a photo's time with Morning, Noon, Evening or Night; a cover that can be moved so
  faces show; video clips ("The moment box, days, clips and covers", in the same paper). Tried on simulated phones with Android 9, 10, 11, 14, 15 and 16 (the whole check on 14: 158 of 158); still to do on a real
  phone: record one short clip in the moment box. **Wayfare's Play file, build 14, was made before it.**
- **Live with it:** a word typed in a panel while the phone was very busy could get letters twice
  ("BenBengaluru"), about once in 30 words on a simulated Android 10. Repaired; 335 of 335 words right since ("Typing in a panel or a
  question", in the same paper).
- **Small, seen once, not repaired:** while the first backup after opening runs, a line stands under the name on Journeys. When it
  goes, the tiles move up a little, and a tap on a journey at just that moment had no effect. A second tap should open it.

**Supabase is on its Pro plan since 28 December,** for Wayfare and TwoTickets together. It makes a
[copy of each database every day](https://supabase.com/docs/guides/platform/backups), keeps seven of them, and never pauses a
project. Look once at Supabase, project wayfare, Database, Backups, whether the first copy is there. The copies hold no files:
a photo deleted on the server is gone.

Only the owner can do these: the website's protective headers, in Render's dashboard (Render reads no headers from this
repository). And, less urgent now, a second copy of the database outside Supabase: the two secrets `WAYFARE_DB_URL` and
`WAYFARE_BACKUP_PASSPHRASE` in the backups repository, then one backup by hand.

**Two new forms in Play Console,** both with a last day (Google's rules of 2026):

- **By 27 January 2027, for Wayfare: Location permissions** (App content). Every app with precise location needs it. The
  answers to paste are in `apps/wayfare-mobile/store/DATA_SAFETY_AND_PRIVACY.md`, under "Permissions declarations".
- **By 1 February 2027, for the whole account, TwoTickets too:
  [trader status](https://support.google.com/googleplay/android-developer/answer/17594752)** (Manage account, Account
  details, About you; a trader then confirms it for each app, under App content). Without it Google can block updates and
  take the apps off Play, and a wrong answer can do that too. Whoever offers apps as part of a business is a trader, and
  plans to earn money with them point that way. From 1 March 2027, store pages in the EU and the UK then show the name,
  address and phone number; without a business, only the email address and the country.

## Now (28 Dec 2026)

- **Live:** everything in `main`. The website updates itself after each merge, and so does the Ariyoo server; the web
  version of TwoTickets there has the new People tab, and since 25 December its server is TwoTickets' Supabase function
  (#111); its admin page is https://ariyoo.app/twotickets-admin/. All database scripts have run. Wayfare's phones with
  builds 8 to 11 (version 1.0.0) get its fixes over the air: on 24 December the launch-audit fixes, the new Google
  sign-in, journals that open without signal, and a live location link that stops the phone's location when its time is
  up. The ones below were sent on 25 December (`.eas/workflows/wayfare-ota.yml`, from `main`), after full phone checks on
  Android 14 and 16. A phone loads them at one start and uses them from the next. Build only from `main`.
- **New on 27 December 2026:** the final audit's corrections, above. For Wayfare the main ones: a trip link that was
  stopped stays stopped on every phone, a trip page shows only that trip's own photos, and "Stop sharing" keeps trying
  until the server has answered (all of them: "Second round of the launch audit" and the part before it in
  `docs/state-machines/WAYFARE.md`).
- **New on 26 December 2026** (website): TwoTickets' web version signs everyone in with one Google button, new or coming
  back, on its welcome page. "Trouble signing in?" opens a panel there, with Tester login. New people choose languages and
  genres, or all of them, and pick their top four from a top 10 of those.
  "Who you'd like to meet" starts with nothing chosen, and no reload button pops up over Explore any more.
- **New on 25 December 2026** (live on the website, sent to Wayfare's phones):
  - Wayfare, **when a phone's clock is wrong or was set back** (by hand after a flight, say): moments could disappear
    from the phone for hours, though they were safe in the cloud. They stay now. A live location link lasts as long as
    it says, "3 days" is no longer refused on a phone whose clock is a second ahead, and the backup and the app lock
    don't wait for the clock to catch up.
  - Wayfare: "Stop sharing" stops at once on a phone without signal too (it could take half a minute), and someone who
    is signed in but has no signal reads that Wayfare can't be reached, not "Sign in". A note with a time in it
    ("Check-in 2:00 pm") stays whole instead of being cut in two at the time, the elevation drawing shows the same
    highest point as the number above it, and a route recorded for months still opens.
  - Wayfare: in "When did it happen?" the row of days couldn't be swiped and began with days still to come, so an older
    day was out of reach. It moves now, begins with today and shows the day you chose. The kinds of expense and
    "Paid by" can be swiped now too. In a new note, "Other" shows as chosen like the other labels.
  - Wayfare: two different photos with the same file name ("image.jpg"), shared into Wayfare together, were both saved as
    the second one, and a photo with a %, # or ? in its file name couldn't be saved. Both are kept now, over the air.
  - Wayfare's first pages, on Android 15 and newer: two handwritten notes lost their last word ("no signal? still"
    instead of "no signal? still saved"). They are whole now.
  - Website: more exact words in Wayfare's privacy policy about a live link that has ended; Wayfare's shared pages and
    their maps can be used with a screen reader; Wayfare's page and Support no longer say that a tester must live in India
    (the test is open in a few other countries too); the home page says that meeting people in TwoTickets opens soon and
    that you can count yourself in; and TwoTickets' web version 1.6.9, in which joining goes on when its server is away for
    a moment, Supabase's own error texts never show, and Meet people has its corrections ("Meet people, checked line by
    line" in that repository's `CHANGELOG.md`).
  - Website: TwoTickets' terms say that India's law applies, in the same words as Wayfare's. They carry the date
    27 December 2026.
  - Website: a link to ariyoo.app no longer says "on Google Play in December 2026" in chats. Links show a new picture
    without a date, Wayfare's its Google Play banner, TwoTickets' its own. (Facebook and WhatsApp may keep the old one for
    some days; Facebook's Sharing Debugger fetches it anew.) The screens on the home page and on Wayfare's page are of
    today's app, no longer those of 2 December.
  - Two more repairs of Wayfare come with the next store build by themselves (further down).
- **Google Cloud for the new sign-in: done.** Checked from outside on 24 December: Google opens its sign-in page for
  `https://ariyoo.app/wayfare/google/`, and refuses an address nobody registered (`redirect_uri_mismatch`). How to
  check it again: `apps/wayfare-mobile/store/GOOGLE_SIGN_IN.md`, section 6.
- **Done earlier:** Play-signing Android OAuth client for `app.ariyoo.wayfare` (13 Dec); Google
  consent screen in production (15 Dec); 12 testers opted in on 18 December.
- **To go public on Google Play:** at least
  [12 testers must stay opted in for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465),
  which is until about 1 January. Then press **Apply for production** in Play Console and answer its
  questions about the test. Google's review usually takes up to a week. Keep a few more than 12 testers:
  the number must not drop below it. A new build doesn't start the 14 days again.
- **Still open for Wayfare:** a look on a real phone (Google sign-in, delete account, live location, voice notes,
  TalkBack); the text of the store listing in Play Console, which still sounds as if an account were optional (paste
  the full description from `apps/wayfare-mobile/store/play-store-listing.md`); new pictures there, because the ones
  made on 2 December show an old version of the app: the best set, with a new feature graphic, is on the branch
  `wayfare-play-screenshots`, in `apps/wayfare-mobile/store/play-shots/final/` (its photos come from Unsplash, whose
  [licence](https://unsplash.com/license) allows commercial use; `photo-credits.csv` there names each photographer). A
  plainer set, the bare screens without captions, is in `apps/wayfare-mobile/store/screenshots/`. Smaller:
  `CI_SIGNUP_SECRET` with the sign-up function; old test accounts on the live database, but not the demo account whose
  login is in Play Console (App access): Google's reviewers sign in with it; iOS submit IDs (only for an iOS launch).
  Cancel on Google's sheet opens the browser on purpose, for older phones.
- **Supabase's Pro plan: done on 28 December** ($25 a month, and about $10 for the second project). It has 100 GB of files and
  250 GB of traffic a month for both apps together; a backed-up photo takes about 0.3 MB. Now possible too: refusing passwords
  that are known from leaks (Supabase, Authentication).
- **Weather (Open-Meteo), before Wayfare earns money:** its free service is for
  [apps without subscriptions or ads](https://open-meteo.com/en/terms), up to 10,000 requests a day.
  Before adding either, or with thousands of travellers a day, take its
  [paid plan](https://open-meteo.com/en/pricing).
- **`claude/wayfare-story-short-links`:** new trip links as `ariyoo.app/wayfare/s/<id>`, which show the trip's
  own preview in chats without Cloudflare. The address works since 22 December (a Render rule sends it to a
  small Vercel function). The app change waits for Amal's go-ahead; it merges cleanly with this branch.
- **Pull request #109** (friends of a trip add their own moments on its link page; switched off): for after the
  launch. It starts from the version of 21 December, so the trip page has to be brought together with `main` first, and
  it needs a new database script and a new address in Supabase's sign-in settings.

### The website

- It goes live by itself after each merge. Its own checks and the browser checks pass.
- **Pull request #106** (TwoTickets' privacy policy: the app asks Expo for updates) is for the day before TwoTickets'
  first Play build with quick updates (#74 in `prasadamal/letterboxd-dating-app`), not earlier. Set its date first.
- **On launch day, when an app is public** (not before: the pages are right as long as the tests run): in
  `apps/corporate-web` run `node tools/launch-day.mjs wayfare` or `node tools/launch-day.mjs twotickets`, then the checks,
  and merge. It takes "coming soon" and "closed test" off the home page, Wayfare's page, shared trips, invites and Support, and links to the
  app on Google Play. Tried in every order, with all checks (25 December 2026).
  - TwoTickets' web version asks Google Search to leave it out while it is tested. When TwoTickets is public, take the
    line with `noindex` out of `mobile/public/index.html` in `prasadamal/letterboxd-dating-app`, build and copy the web
    version, and add `https://ariyoo.app/twotickets/` to `sitemap.xml`. Its first page also says "Coming soon to Google Play
    and the App Store" (`mobile/components/ComingToStores.web.tsx`): make that a link to the app.
- **Once Meet people opens in TwoTickets:** `node tools/launch-day.mjs meeting` (the home page says that it "opens soon").
- **Someone has to read support@ariyoo.app, several times a day:** every policy and store listing names it. The
  policies promise an answer to a complaint within 24 hours, and that intimate or impersonating content comes down
  within 2 hours.

### The next store build

- **Decided by the owner on 2 January 2027:** the next store build also gets Google's optimising step (R8, below).
- **In build 16 already** (`app.config.ts`; builds before it get it with 16):
  - *Reopening after Android closed the app* (`withFreshStart`). Android closes apps in the background to free memory. A
    photo shared, a link or shortcut tapped, or Google's answer from the browser could get lost when it came right after
    that, and the last "Save to Wayfare" page could show again. Both are repaired in the app's start screen.
  - *Lines that lose their last word on Android 15 and newer* (`withWholeLines`): a line that starts with a small "j"
    ("jaipur trip") could, and so could other alphabets and handwriting. React Native's coming versions do the same, so
    this step can go once Wayfare uses one.
- **Also with it:** a tapped reminder opens its page on a phone that is slow at the start too, where Journeys could replace
  it (`useNotificationRouting`; in `main` since 25 December, and it can go over the air as well).
- **Still open:** a photo from an app that gives no type for it isn't received (`expo-share-intent` 8.0.1). Adukku's
  `patches/expo-share-intent+6.1.1.patch` in `prasadamal/Forward` repairs that for its version of the library. Add it only
  right before a store build: a patch counts as native code, and fixes over the air would stop fitting the builds on phones.
- **Still open, found on 27 December:** when the phone's clock is set back by hand during a route, no more positions reach
  Wayfare until the clock has caught up. `expo-location` (57.0.24, and 58.0.24 too) leaves out a position whose time isn't
  later than the last one's. The repair is one comparison in its `LocationTaskConsumer.kt`, by `elapsedRealtimeNanos`
  instead of `time`, as a patch, so it waits for a store build too. Until then a restart of the phone helps: the route goes
  on once Wayfare is opened (`CHECKS=clock-route`, on Android 14 and 16). Phones that set their time by themselves never
  have this, also not in another time zone. An emulator gives its positions the phone's time; one from satellites has
  [the satellites' time](https://developer.android.com/reference/android/location/Location), so a real phone may never
  show it outdoors.
- **Play Console's "2 actions recommended"** (release 16, seen on 2 January 2027): advice, nothing is blocked.
  - *Edge-to-edge: outdated calls.* They are in React Native and Google's own design library, not in Wayfare's code. Expo 58 (React Native 0.88.2)
    has fewer of them, not none, so Google's point may stay for a while.
  - *Let R8 optimise the app.* The app is shrunk already, but Expo's template asks for `proguard-android.txt`, which leaves the optimising out. A small config
    plugin can ask for `proguard-android-optimize.txt` (Expo 58's template does by itself). It changes the build, so it waits for a store build and
    needs the phone test afterwards. Don't merge it before that: updates over the air would stop reaching build 16. The same goes for TwoTickets.
    **The owner said yes on 2 January 2027:** it goes into the next store build of both apps, whenever they ask for one.
- **The camera on Android 7 to 9** can come back with it (`docs/state-machines/WAYFARE.md`, "The camera on Android 7 to 9"). **Smaller clips on
  Android** need it too, if the owner wants them.
- **Once Wayfare uses Expo 58.2 or later,** Android no longer refuses calls to the diary by mistake, and
  `src/lib/refusedCall.ts` can go (Expo repaired it there, not for Expo 57).

## Earlier (4 Dec 2026)

Last updated: 4 Dec 2026. **Merged to `main`** (commit `44c9060`). `main` now has everything: this
branch's work (over-the-air fixes, native Google sign-in, the deep-check fixes) and the other session's
(one PDF journal, pages on ariyoo.app, Expo SDK 57 bug-fix updates).

## Where we stand

### Checks
- **Unit tests:** 279, all pass, in three time zones (UTC, Los Angeles, India). Type-check is clean.
- **Web preview:** about 35 screens opened with no errors. Form checks confirmed: journey name
  required; budget can't be 0, have more than 2 decimals or be too big; UPI; feedback.
- **Android emulator (Pixel 6, Android 14): all 61 checks pass on the merged app** (`d6630e9`, which is
  `main`): https://github.com/prasadamal/ariyoo-clone/actions/runs/47434413282
  - Passed: sign-up; plan; expenses; keyboard not covering buttons; two accounts on one phone;
    restore from backup; route + live location (on, off, closed and reopened, offline, screen off);
    budget add/edit/delete with validation; moving plan items between days; settings (dark, light,
    auto); **photos shared in from other apps in all 7 formats** (camera JPEG, PNG screenshot, WebP,
    GIF, HEIC, AVIF, panorama), the camera photo landing on the day it was taken; killed in the
    background; no network; dark mode + 130% text; 4,000 random taps with 0 crashes and 0 freezes;
    account delete; guest diary offline; packing; a moment's time; fixes without a
    store review.
  - Getting there took a few test-script fixes, none in the app: taps sent while a closing panel was
    still fading, and keys or taps the emulator dropped. Details in
    `apps/wayfare-mobile/store/DEVICE_ACCEPTANCE.md`.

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
2. ~~Google sign-in on the Play build: add the Play App Signing SHA-1 to the Android OAuth client in
   Google Cloud.~~ Done on 13 December.
3. **`CI_SIGNUP_SECRET`** isn't set in the repo's Actions secrets. The checks still pass, but they warn
   about it every run. Add it, or tell me to drop the warning.

### For me (or next session)
4. ~~Confirm the phone checks are green on `main` after the merge.~~ Done: all 61 pass.
5. ~~Record the results in `apps/wayfare-mobile/store/DEVICE_ACCEPTANCE.md`.~~ Done.

### Still manual (can't be automated on the CI emulator)
6. **Voice notes:** microphone permission, quick start/stop, saving (the emulator has no audio).
7. **TalkBack** focus order on a real phone.
8. **iOS:** nothing has been run on an iPhone; the builds and checks are Android only.

### Known limits (fine for now, worth knowing)
- Video clips stay on the phone they were added on: no backup, not on the trip link. Backing them up costs storage; that is the
  owner's decision.
- The trip link's page doesn't follow a cover that was moved in the app yet (a change to the live database, `story_cover`, and the website).
- Android's share menu offers Wayfare for photos and text, not for videos, until a new native build.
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
