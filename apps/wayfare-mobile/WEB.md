# Wayfare in the browser

`https://ariyoo.app/wayfare/app/`: the same app as on Android, for iPhones (until the App Store app is out) and computers.
On an iPhone: open it in Safari, Share → **Add to Home Screen**. From there it opens full screen, also without signal.

## How it is made

One app, one source. `npm run build:web` exports it for the browser; there is no second copy of any screen.

- **What only a phone has** (files, camera, calendar, texts, location, fingerprint, reminders) gets a stand-in from `src/web/`.
  `metro.config.js` puts it in the place of the Expo package, for the web only. The Android app never contains it, and its
  native fingerprint doesn't change.
- **Files that end in `.web.ts(x)`** take the place of the file with the same name (map, pull to refresh, install button, ...).
- **The diary** is the same SQLite database (`src/web/keptVfs.js` keeps it in the browser's own storage, all of a change or none).
- **Photos, voice notes and clips** lie in the browser's file store and are answered by the offline helper (`public/sw.js`) under
  addresses that exist only on this device (`src/web/fileSystem.ts`).
- **Photos for a moment** are not kept as the camera took them: 30 photos of 12 megapixels were read and copied in full before the page
  could go on, and made smaller only at Save, one after the other. Now the page opens at once, two photos at a time are made smaller in the
  background and written straight to where the journal keeps them, and Save has nothing left to copy (`src/web/readyPhotos.ts`,
  `src/lib/readyPhoto.ts`). A worker beside the page does it (`public/photo-worker.js`, `src/web/besidePage.ts`), so the page never freezes;
  where a browser has no such drawing, or doesn't turn photos upright there, the page does it as before. Covers, posts and chat still
  get the photo itself.
- **Photos that are only in the cloud** are kept by the offline helper once they were seen (the 300 newest), so they are there without signal
  and aren't downloaded again (`wayfare-seen-photos` in `public/sw.js`). They go when the journals are removed.
- **Buttons and fitting text**: a browser leaves out the touch area beside a small button and "smaller until it fits". `src/web/pressable.tsx` (put in the
  place of every button by `metro.config.js`) and `src/ui/FitText.web.tsx` do both.
- **Clips** are measured before they are copied: over 60 seconds, over 150 MB or more than the browser has room for is refused with the reason.
- **Backup, sign-in and links** use the same server, rules and accounts as the phone app. Nothing on the server is different.
- **Google** sends people back over `ariyoo.app/wayfare/google/`, which is registered already (`store/GOOGLE_SIGN_IN.md`).

## What is different from the Android app

| | In the browser |
| --- | --- |
| Recording a route, live location | Only while Wayfare is open on the screen, which stays lit. No website gets a location in the background. The screens say so before the start |
| Reminders with Wayfare closed | Through the phone's calendar: Settings puts the diary and packing reminders in it |
| News from Wayfare (the owner's rare messages) | Web Push, through the offline helper. On an iPhone only for Wayfare on the Home Screen (iOS 16.4 or later); Safari says so |
| Check-in timer | Rings while Wayfare is open. The page says to set an alarm too |
| Home Screen widgets, share menu, app shortcuts | iPhones offer none of these to web apps. Android's and computers' browsers have the shortcuts |
| "Camera or library?" | An iPhone and a computer ask by themselves, so Wayfare doesn't ask before them (`src/lib/device.ts`). On Android it does |
| Photos in full screen | Swiped with a finger, as in the app. On a computer: arrows on the page and on the keyboard |
| Photos taken in Wayfare | Not copied to the gallery. Clips and covers can be saved before journals are removed |
| Place names for a position | From a list that comes with the app (`public/data/towns.json`), so the position goes to nobody |
| App lock | A passkey of this device (Face ID, fingerprint or passcode) |
| Updates | New versions download by themselves; "Restart" is offered where the phone app offers its fixes |

**Fingers.** A browser scrolls only where the page lets it. A view with gestures (`GestureDetector`) takes every movement unless it
says otherwise: give it `touchAction` (`src/ui/ZoomableImage.tsx`), or nothing under it can be swiped or scrolled.

**Wide windows.** Wayfare is a column in the middle there. A page that calculates with its width asks `usePageDimensions`
(`src/lib/pageWidth.ts`), not `useWindowDimensions`.

**Storage.** A browser may clear a website's data. Safari does after 7 days of use without a visit, unless the site is on the
Home Screen. So Wayfare asks the browser to keep its data, advises the Home Screen, and says plainly that cloud backup is what
keeps a journal safe.

## Try it, test it, publish it

```bash
npm run build:web                       # → dist-web/
npm run serve:web                       # http://localhost:4174/wayfare/app/
node scripts/web-smoke.mjs              # uses it like a person would; add names to run only those: route,backup
```

The test needs no server and no account: a made-up one stands in (`scripts/web-smoke/`), and nothing reaches the real one.
`.github/workflows/wayfare-web.yml` runs it in the engines of Safari, Chrome and Firefox on every change.

To publish:

```bash
rm -rf ../corporate-web/wayfare/app && cp -r dist-web ../corporate-web/wayfare/app
git add -f ../corporate-web/wayfare/app
```

Then the website's own tests (`apps/corporate-web/README.md`). A merge into `main` puts it live. Change nothing in the copy itself.

## Settings outside the code

- **Supabase → Authentication → URL Configuration → Redirect URLs:** `https://ariyoo.app/wayfare/app/login`,
  `https://ariyoo.app/wayfare/app/reset-password` and `https://ariyoo.app/wayfare/app/auth-callback`. Without them the links in
  Wayfare's emails (confirm the address, new password) open the website's start page. Google sign-in doesn't need them.
- **Render:** none. Addresses with an id (`/wayfare/app/trip/<id>`) are opened by the site's `404.html` and `open-link.js`.
- **Search engines** are asked to leave it out (`robots` in `public/index.html`) until the owner wants it found.

## Not proven yet

Tried in the engines of Safari, Chrome and Firefox, not on a real iPhone. To look at there: adding it to the Home Screen, a photo from
the camera, a voice note, Face ID, a route on a walk, and a backup that comes back.
