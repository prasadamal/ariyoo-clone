# Google Play Data safety — Wayfare first release (Android)

Answers mirror the privacy policy (https://ariyoo.app/wayfare/privacy/, source `apps/corporate-web/wayfare/privacy/index.html`).
Re-check them whenever a feature changes. Community features (feed, chat, nearby, trip
matching) are switched off in this release, so they are not declared.

## Data safety form

- **Does your app collect or share any of the required user data types?** Yes.
- **Is all user data encrypted in transit?** Yes (HTTPS only).
- **Do you provide a way for users to request that their data be deleted?** Yes: in the app
  (You → Settings → Delete account) and on the web.
- **Delete account URL:** `https://ariyoo.app/wayfare/delete-account/`
- **Is data shared with third parties?** No. Supabase, Expo, Open-Meteo and OpenFreeMap process
  data on our behalf (service providers), which Play does not count as sharing. Place names come from
  the phone's own maps service (Google on Android, Apple on iPhone).

| Data type | Collected | Required or optional | Purposes | What it is |
| --- | --- | --- | --- | --- |
| Location → Precise location | Yes | Optional | App functionality | The place of a moment (tapped, or by itself while a journey is on; can be switched off), recorded routes, live-location links |
| Personal info → Name | Yes | Required for an account | App functionality, Account management | Display name |
| Personal info → Email address | Yes | Required for an account | Account management | Sign-in; never shown to others |
| Personal info → User IDs | Yes | Required for an account | App functionality | Username (used to add people to a journey) |
| Personal info → Other info | Yes | Optional | App functionality | Bio, home region |
| Photos and videos → Photos | Yes | Optional | App functionality | Photos added to moments (journey covers stay on the phone) |
| Photos and videos → Videos | No | | | Video clips added to moments stay on the phone and are never uploaded |
| Audio → Voice or sound recordings | Yes | Optional | App functionality | Voice notes |
| App activity → Other user-generated content | Yes | Optional | App functionality | Journal text, plans, packing lists, expenses |
| App activity → App interactions | Yes | Optional (asked once; nothing sent until the user says yes; switch in Settings) | Analytics | Anonymous usage counts ("app opened", "moment added"), not linked to the account |
| App info and performance → Crash logs, Diagnostics | Yes | **Required** | Analytics, App functionality | Wayfare's own crash reports with personal details removed: sent unless the user turns them off (own switch in Settings; usage counts still wait for a yes). Required because of Expo's update service: if a downloaded fix fails to start, the next update check sends that fix's ID and its error message (Expo deletes the message after 3 days) |
| Device or other IDs | Yes | **Required** | App functionality, Analytics | Random install ID that every update check sends to Expo's update service (always); push token (if notifications are on); a separate random install ID for usage counts (only after the user says yes). Before the owner sends the first notification from the admin console, also tick **Developer communications**: Play's name for "news or notifications about the app or the developer" |
| Financial info | No | | | Expenses are notes the user types, not payment data. Wayfare has no payments or UPI. |
| Contacts, Messages, Calendar, Web history, Health | No | | | "Add to calendar" hands the journey to the calendar app; Wayfare has no calendar access |

For every row: **collected, not shared; processed ephemerally: No; data is encrypted in transit: Yes.**

Why two rows are **Required**: Wayfare ships fixes through Expo's update service (EAS Update,
`expo-updates`). Every start checks for a fix, and that check can't be switched off, so Play counts
its install ID and its "a fix failed to start" report as required. Expo's own guide gives the same
answers: https://docs.expo.dev/eas-update/store-privacy-declarations/. Wayfare's own usage counts
are still asked for first (crash reports are on unless turned off); say so in the row's description if Play offers space.

## Permissions declarations (Play Console → App content)

- **Photo and video permissions:** not needed. Photos come from the system photo picker, and
  every `READ_MEDIA_*` and storage permission is removed from the build. One exception from 1.1.0 on:
  `WRITE_EXTERNAL_STORAGE` for Android 7 to 9 only (`maxSdkVersion` 28), which the camera needs there.
- **Location permissions (background):** not needed. `ACCESS_BACKGROUND_LOCATION` is removed.
- **Location permissions (precise): fill in before 27 January 2027.** From that day
  [Google Play acts against apps](https://support.google.com/googleplay/android-developer/answer/17033915)
  that ask for `ACCESS_FINE_LOCATION` and haven't sent this form. Play Console → Monitor and improve →
  Policy and programs → App content → Location permissions. If the form isn't there yet, look again in
  January; Play Console also offers 60 more days.
  - *Which user-facing features require ACCESS_FINE_LOCATION?* "1. Route recording: on a journey's Route tab
    the user taps Start recording. Until they tap Stop, Wayfare draws the path they walk, ride or drive, with
    its distance and climb. 2. Live location: the user can create a private link that shows their position to
    the people they send it to, until they stop it or its time is up. A notification is shown the whole time."
  - *Why isn't ACCESS_COARSE_LOCATION or the location button sufficient?* "A route is a line through many
    points, taken while the user moves and the screen is off: every 15 seconds or 10 metres in Precise mode,
    about every minute or 25 metres in Battery saver. Approximate location only says which few square
    kilometres the user is in, so the path, its distance and its climb would be wrong, and someone who
    follows a live link for safety could not find the user. The location button gives a position for a
    one-time need; these features need positions for as long as the recording or the link runs. Both start
    only when the user starts them. Wayfare doesn't ask for background location."
  - Later, when the app targets Android 17: a single position, such as the place on a moment, must then come
    from Android's location button.
- **Foreground service — Location (`FOREGROUND_SERVICE_LOCATION`):** declare it.
  Use case: user-initiated route recording and live-location sharing.
  Description: "When the user taps Start recording on a journey's Route tab, or starts a
  live-location link, Wayfare keeps recording location with the screen off. A notification is
  shown the whole time and the user can stop it from the app at any time."
  Video (unlisted YouTube link): open a journey → Route → Start recording → home screen with the
  notification showing → screen off and on → back in the app → Stop recording. The device checks
  record exactly this on every APK build: `fgs-location-video.mp4` in the `device-results` download.

## Content rating (IARC questionnaire)

- Category: Reference, News or Educational? No → choose **Utility, Productivity, Communication
  or Other**.
- Violence, sexuality, language, controlled substances, gambling: **No** to all.
- Users can interact or exchange content: **Yes** (public story links; sharing a journey with
  other people is switched off in this version). Shares location: **Yes** (live-location links the user starts).
- Expected result: rated for everyone or teens; the app itself is 18+ by its Terms.

## Target audience and content (Play Console)

- Target age groups: **18 and over** only. Not designed for children.
- Ads: **No ads.**
- News app: No. Government app: No.
- **Financial features declaration:** answer "My app doesn't provide any financial features".
  Wayfare never moves money, holds balances, or reads bank or card data. Expenses are notes the
  user types. (Settle up only records "Paid"; Wayfare has no UPI or payment links.)
- **Health apps declaration:** the Safety screen shows fixed, general altitude-sickness
  guidance, marked "General guidance, not medical advice". No health data is collected, nothing
  is measured, and nothing is personalised. Answer that the app has no health features; if the
  form asks about health or medical *information* content, tick the closest
  "medical reference / education" option rather than leaving it out.
- App access: the demo email login, or any Google account (see `APP_REVIEW_NOTES.md`).

## Export compliance

HTTPS only; `usesNonExemptEncryption: false` in `app.config.ts`.
