# Wayfare on iPhone: what you (Amal) need to do

Plain steps, in order. You do not need a Mac. Never paste passwords, keys or codes into a chat:
the steps below say exactly where each one goes. Things that cost money are marked 💳.

Time needed: about 1 hour of your time, plus 1–2 days waiting for Apple to approve the account.
Parts 1 and 2 count for TwoTickets too; its own steps are in the letterboxd-dating-app repository,
`docs/store/app-store/IPHONE_LAUNCH.md`.

---

## Part 1. Join the Apple Developer Program 💳 ($99 a year)

1. On your phone or computer, open **https://developer.apple.com/programs/enroll/**
2. Tap **Start your enrollment** and sign in with your Apple ID (the one on your iPhone is fine).
   If asked, turn on two-factor authentication.
3. Choose **Individual / Sole Proprietor**.
   - The App Store will then show **your own name** as the seller. That's normal.
   - To show "Ariyoo" instead you'd need a registered company and a free D-U-N-S number. You
     can switch later; it doesn't block the launch.
4. Fill in your details exactly as on your ID, accept the agreement and pay.
5. Wait for the email "Welcome to the Apple Developer Program" (usually within 48 hours).

**Tell me:** "Apple account approved". Nothing else.

---

## Part 2. Find your Team ID (2 minutes)

1. Open **https://developer.apple.com/account** and sign in.
2. Scroll to **Membership details**.
3. Copy the **Team ID** (10 letters and numbers, like `A1B2C3D4E5`).

**Tell me the Team ID.** It is not a secret (it's printed inside every app), so chat is fine.

---

## Part 3. Let EAS make Wayfare's Apple certificates (once, about 15 minutes, free)

This is the only step that needs a computer (Windows or Mac). It signs in to Apple once and stores
everything on Expo's servers, so every future iPhone build runs from the cloud.

1. Install **Node.js**: open **https://nodejs.org**, download the **LTS** version, install it
   with all the default options.
2. Download the iPhone code: open
   **https://github.com/prasadamal/ariyoo-clone/archive/refs/heads/main.zip**
   (sign in to GitHub if asked), then unzip it.
3. Open a terminal **in the app folder**:
   - Windows: open the unzipped folder, then `apps` → `wayfare-mobile`. Click the address bar,
     type `powershell` and press Enter.
   - Mac: open Terminal, type `cd ` (with a space), drag the `wayfare-mobile` folder onto the
     window, press Enter.
4. Type each line below and press Enter. Wait for each to finish:
   ```
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest credentials --platform ios
   ```
   - `login`: use your **Expo** account (the one that owns the Android builds).
   - `credentials`: choose **production**, then **Yes** to "Log in to your Apple account", and
     sign in with your **Apple** ID. Approve the code on your iPhone.
   - When it asks about anything ("Generate a new Apple Distribution Certificate?",
     "Generate a new Apple Provisioning Profile?", "Set up Push Notifications?"), answer **Yes**.
   - If it offers **"App Store Connect: Manage your API Key"** → **Set up your project to use an
     API Key for EAS Submit** → **Generate a new App Store Connect API Key**: say **Yes**. That lets
     me upload builds to TestFlight later without your password.
   - It sets up the app **and** its widget part (`app.ariyoo.wayfare.widgets`). Say yes for both.
5. When it says everything is set, close the window. You can delete the downloaded folder.

**Tell me:** "Certificates done".

---

## Part 4. Create the app in App Store Connect (5 minutes)

1. Open **https://appstoreconnect.apple.com** → **Apps** → the blue **+** → **New App**.
2. Fill in:
   - Platforms: **iOS**
   - Name: `Wayfare: Travel Journal`
   - Primary language: **English (U.S.)**
   - Bundle ID: choose **app.ariyoo.wayfare** (it appears after Part 3)
   - SKU: `wayfare-ios`
   - User access: **Full Access**
3. Tap **Create**.
4. Open **App Information** (left side). Copy the **Apple ID** number (10 digits, like `6745123456`).

**Tell me that 10-digit number.** Not a secret either. It also turns on "Rate Wayfare" in the iPhone app's Settings
(`APP_STORE_ID` in `src/config.ts`); until then iPhones don't show that row.

---

## Part 5. Turn on "Continue with Apple" in Supabase (5 minutes)

⚠️ This changes the live sign-in settings. It only **adds** Apple; Google and current accounts
are not touched. Do it when you're ready, or tell me "go ahead" and I'll do it with you.

1. Open **https://supabase.com/dashboard/project/ujtylwimukufmbungnju/auth/providers**
2. Find **Apple** and open it. Switch **Enable Sign in with Apple** on.
3. In **Client IDs**, type: `app.ariyoo.wayfare`
4. Leave **Secret Key (for OAuth)** empty. The app uses Apple's own sheet, which doesn't need it.
5. Tap **Save**.

Until this is done, the iPhone app shows "Apple sign-in isn't available right now" on that button.

---

## Part 6. The Apple key for account deletion (10 minutes)

Apple requires that deleting a Wayfare account also cancels its "Sign in with Apple". That needs
one key from Apple, saved **only in Supabase** (never in chat, email or the code).

1. Open **https://developer.apple.com/account/resources/authkeys/list** → the blue **+**.
2. Key name: `Wayfare Sign in with Apple`. Tick **Sign in with Apple** → **Configure** → choose
   **app.ariyoo.wayfare** → **Save** → **Continue** → **Register**.
3. Note the **Key ID** (10 characters) and tap **Download**. You get a file named like
   `AuthKey_ABCDE12345.p8`. **Apple lets you download it only once.** Keep it somewhere safe.
4. Open **https://supabase.com/dashboard/project/ujtylwimukufmbungnju/functions/secrets** and add
   four secrets (**Add new secret** for each):

   | Name | Value |
   | --- | --- |
   | `APPLE_TEAM_ID` | your Team ID from Part 2 |
   | `APPLE_KEY_ID` | the Key ID from step 3 |
   | `APPLE_CLIENT_ID` | `app.ariyoo.wayfare` |
   | `APPLE_PRIVATE_KEY` | open the `.p8` file in Notepad (Windows) or TextEdit (Mac), select **all** the text including the `-----BEGIN` and `-----END` lines, copy, paste |

5. Tap **Save**.

**Tell me:** "Apple key saved". I'll then ask your OK to switch on the small server function
that uses it (`apple-revoke`).

---

## Part 7. First test on your iPhone 💳 (uses EAS build credits; I ask first)

1. I start an iPhone build from here (about 20–30 minutes) and send it to **TestFlight**.
2. On your iPhone, install **TestFlight** from the App Store.
3. You'll get an email "Wayfare is ready to test". Open it on the iPhone → **View in TestFlight** →
   **Install**.
4. Try: sign in with Apple and with Google; start a journey, record a route and lock
   the phone (the Lock Screen and the Dynamic Island should show the recording); add the Wayfare
   widget to the Home Screen; long-press the app icon.

Tell me what you see, especially anything that looks wrong. Screenshots help.

---

## Part 8. Screenshots and submission (I prepare, you approve)

- I make the App Store screenshots (6.9" iPhone, 1320 × 2868) from the test build.
- The listing text, privacy answers and review notes are ready: `app-store-listing.md`,
  `APP_STORE_REVIEW_NOTES.md`.
- Submitting for review is public, so I'll only do it when you say so.

---

## What you do NOT need

- A Mac or Xcode.
- A separate iPhone Google sign-in setup: "Continue with Google" on iPhone already works through
  Apple's secure sign-in window.
- An iPad: this first version is iPhone only.
