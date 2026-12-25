# "Continue with Google" without a browser (Android)

Google's own sheet slides up with the Google accounts already on the phone ("Continue as …"),
like Reddit and most big apps. No browser opens and nothing is typed. The code is in the app
(`modules/wayfare-google-credential`, `src/lib/googleSignIn.ts`). It stays off, and "Continue with
Google" keeps opening a browser as it does today, until steps 1–3 are done. Nothing breaks if a
step is missing: the app falls back to the browser and logs why (step 5).

## 1. Find the web client ID (2 minutes)

Supabase → Authentication → Sign In / Providers → **Google** → **Client IDs**. It ends in
`.apps.googleusercontent.com`. In Google Cloud it is the **Web application** client under APIs &
Services → Credentials, in the same project. It is public (every Google sign-in link shows it), so it
can live in the repository.

## 2. Register every key that signs Wayfare (10 minutes, plus once after the first Play upload)

Google only answers apps whose signing key it knows. In the **same Google Cloud project**:
APIs & Services → Credentials → **Create credentials → OAuth client ID → Android**.
Package name `app.ariyoo.wayfare`, then one SHA-1 fingerprint. Create **one Android client per key**:

| Key | Where to find its SHA-1 |
| --- | --- |
| Expo's upload key (store builds from EAS) | `npx eas-cli credentials -p android` → production → "SHA1 Fingerprint" |
| **Google Play's app signing key** | Play Console → Wayfare → Test and release → App integrity → App signing → "App signing key certificate". Appears after the first upload. **Without it the sheet fails for everyone who installs from Play** (they still get in through the browser). |
| GitHub test APKs | Actions → "Wayfare APK" → a run → `device-checks` log → "SHA-1 for Google Cloud" |

The Android clients' own IDs aren't used anywhere; registering them is what lets Google answer.

## 3. Put the web client ID in the builds

Add it to `eas.json`, in `build.production.env` and `build.preview.env`:

```json
"EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID": "1234567890-abc123.apps.googleusercontent.com"
```

And for test APKs, the same line under `env:` in `.github/workflows/wayfare-apk-github.yml`.
It's only a setting for the JavaScript, so a store build that already has the module can get it
as a fix without a store review (README, "Shipping a fix without a store review").

## 4. Supabase: nothing to change

Google's token names the web client ID as its audience, which the Google provider already
accepts. Leave **Skip nonce checks** off: Wayfare sends a nonce, so tokens can't be replayed.
The consent screen still has to be **In production** (SUBMISSION_CHECKLIST.md).

## 5. Check it

- `npm run preflight` no longer warns about `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- On a phone with the closed-test build: You → Sign in → **Continue with Google** → Google's sheet
  shows the phone's accounts → pick one → signed in. The same Google account as before lands in
  the same Wayfare account.
- If a browser opens instead, the reason is in the crash reports (from phones that said yes to
  usage reports) under `google-sheet`: **28444** or "developer console is not set up correctly"
  means a key from step 2 is missing; "audience" means step 1 used the wrong client ID.

## 6. When it does open a browser: Google's page says "ariyoo.app"

Google's page names the site it sends people back to. Through Supabase that is the project's long
`….supabase.co` address, which looks like a scam. So the browser way goes Google →
`https://ariyoo.app/wayfare/google/` (`apps/corporate-web/wayfare/google/`) → the app, which gives
Google's signed token to Supabase, the same as the sheet does (`src/lib/googleWebRules.ts`). Same web
client ID, so the same accounts.

**One setting in Google Cloud, before the app that uses it goes out:** project Wayfare → Google Auth
Platform → Clients → the **Web application** client → **Authorized redirect URIs** → Add
`https://ariyoo.app/wayfare/google/` (exactly, with the last `/`). Keep the Supabase address that is
already there: older copies of the app and the fallback use it. Google can take from 5 minutes to a
few hours to follow. Without the setting, Google's page says "Access blocked … redirect_uri_mismatch".

**Done:** checked on 24 December 2026. To check it again without a phone, open
[this sign-in page](https://accounts.google.com/o/oauth2/v2/auth?client_id=534971964929-biga0qvh5e8vjjl88ta0imqckk0stnu3.apps.googleusercontent.com&redirect_uri=https%3A%2F%2Fariyoo.app%2Fwayfare%2Fgoogle%2F&response_type=id_token&scope=openid%20email%20profile&nonce=check):
it should ask for a Google account.

The app falls back to Supabase's address when `ariyoo.app/wayfare/google/` doesn't answer, when Google
or Supabase refuses the new way, and after two browser trips in a row that never came back. The
reason is in the crash reports under `google-website`.

Not chosen: Supabase's custom domain (a paid add-on on a paid plan).
