# Wayfare 1.0 — Google Play submission (closed test first)

Package **`app.ariyoo.wayfare`** · version **1.0.0** · developer name **Ariyoo** · contact
**support@ariyoo.app** · website **https://ariyoo.app/wayfare/**

A personal Play developer account must run a **closed test with at least 12 testers for 14 days in a
row** before it can apply for production. So: closed test now, production after the 14 days.

## Ready in this repository

| What | Where |
| --- | --- |
| Store listing text (name, short and full description, category) | `play-store-listing.md` |
| 8 phone screenshots, 1080 × 1920 | `screenshots/` |
| App icon 512 × 512 and feature graphic 1024 × 500 | `play-icon-512.png`, `feature-graphic.png` |
| Privacy policy URL | https://ariyoo.app/wayfare/privacy/ |
| Account deletion URL | https://ariyoo.app/wayfare/delete-account/ |
| Data safety answers | `DATA_SAFETY_AND_PRIVACY.md` |
| Reviewer notes (the demo email login, or any Google account) | `APP_REVIEW_NOTES.md` |
| Foreground-service (location) video | `fgs-location-video.mp4` in the `device-results` download of every APK build |

## Steps

### 1. Check the package name is free (2 minutes)
Open `https://play.google.com/store/apps/details?id=app.ariyoo.wayfare`. "We're sorry, the requested URL was
not found" means it is free. If an app is there, stop and tell us: the name must change before the
first upload, because it can never change afterwards.

### 2. Build the release file (AAB)
```bash
cd apps/wayfare-mobile
npm ci
npx eas-cli login            # the Expo account that owns the project (owner: prasadaamals-team)
npx eas-cli build --platform android --profile production
```
EAS creates the upload key the first time (answer **Yes** to "Generate a new Android Keystore").
Download the `.aab` when the build finishes.

### 3. Create the app in Play Console
Create app → name **Wayfare: Travel Journal** · language English (India) · **App** · **Free** ·
tick the declarations.

### 4. App content (Policy → App content)
- Privacy policy → https://ariyoo.app/wayfare/privacy/
- App access → "All or some functionality is restricted": the demo email login (keep that account until
  Google has approved the app); paste the notes from `APP_REVIEW_NOTES.md`
- Ads → **No**
- Content rating → questionnaire as in `DATA_SAFETY_AND_PRIVACY.md`
- Target audience → **18 and over** only
- Data safety → copy `DATA_SAFETY_AND_PRIVACY.md`; deletion URL https://ariyoo.app/wayfare/delete-account/
- Financial features → "My app doesn't provide any financial features"
- Health → no health features
- Government app → No · News app → No
- Foreground service permissions → **Location**: tick "user-initiated location sharing / tracking",
  paste the description from `DATA_SAFETY_AND_PRIVACY.md`, and the unlisted YouTube link of
  `fgs-location-video.mp4`
- Location permissions (new, by 27 January 2027) → paste the two answers from `DATA_SAFETY_AND_PRIVACY.md`

### 5. Store listing (Grow → Store presence → Main store listing)
Paste from `play-store-listing.md`; upload the icon, feature graphic and the 8 screenshots.
Category **Travel & Local**; email support@ariyoo.app; website https://ariyoo.app/wayfare/.

### 6. Closed test (Test and release → Testing → Closed testing)
1. Use the ready-made **Closed testing** track (Play calls it "Alpha"; `eas submit` uploads there), choose
   **India** (and any other countries your testers are in). Internal testing does not count toward the
   12 testers for 14 days, so don't use it for this.
2. Testers → create an email list with at least 12 Gmail addresses (yours can be one of them).
3. Create a release → upload the `.aab` → release notes "Wayfare 1.0" → **Send for review**.
4. Review usually takes a few days for a new app. When it is approved, copy the **opt-in link**
   and send it to the testers. Each tester opens it, taps **Become a tester**, then installs from Play.
5. Keep at least 12 testers opted in for 14 days in a row; ask them to open the app on several days.

### 7. After the 14 days
Dashboard → **Apply for production** → answer the questions about the test → production release.

## Before you press "Send for review"

- [ ] Package name checked (step 1)
- [ ] Google sign-in consent screen is **In production** (Google Cloud console → Google Auth
      platform → Audience). In "Testing", only listed test users can sign in with Google.
- [x] No mail service is needed: people join with Google. (If
      sign-up by email is ever offered, set up SMTP first, in Supabase → Authentication → Emails:
      its built-in sender only reaches your own team's addresses.)
- [ ] Continue with Google signs in on a phone that installed Wayfare from the closed test
- [ ] Google's own sign-in sheet (no browser): Play's app signing key is registered with Google
      (`GOOGLE_SIGN_IN.md`, step 2)
- [ ] The foreground-service video is on YouTube as **Unlisted**
- [ ] Data safety: **Device or other IDs** and **Crash logs** are marked **Required** (app fixes
      through Expo, see `DATA_SAFETY_AND_PRIVACY.md`)

## Fixing a bug after release

Most bugs are JavaScript: once the fix is on `main`, send it to installed phones in hours, with no
review, with Expo's workflow "Wayfare fix to installed apps (production)" (README, "Shipping a fix
without a store review"; or ask Claude to start it). It reaches the builds with the same native code.
Builds made before `expo-updates` was added can't receive fixes, so make the closed-test build from
`main` after it landed.

## Later

- Push notifications from the server need Firebase (`google-services.json`, see `EAS_SECRETS.md`).
  Wayfare 1.0 only uses reminders set on the phone, which work without it.
- iPhone: `app-store-listing.md`, after Android is live.
