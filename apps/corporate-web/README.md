# Ariyoo website (ariyoo.app)

One home for every Ariyoo app. Plain HTML and one stylesheet: no framework, no build step, no
JavaScript on the information pages, no cookies and nothing loaded from other sites. Hosted on
Render (static site `ariyoo-website`, deploys from `main`), with the domain on Cloudflare.

The menus (the app launcher, the phone menu) and the help-center topic filter work without scripts,
using HTML popovers and CSS. Page-to-page fades and the gentle scroll reveals are CSS too, and they
switch off for people who ask their device for reduced motion.

## Pages

| Address | File | What it is |
| --- | --- | --- |
| `/` | `index.html` | Home: every app, what runs in the browser, our promises, what's next, the team |
| `/apps/` | `apps/index.html` | All apps, side by side, with a comparison table and Ariyoo (2027) |
| `/wayfare/` | `wayfare/index.html` | Wayfare: features, ten real screenshots, privacy, how to join the test |
| `/twotickets/` | `twotickets/index.html` | TwoTickets: features, how it works, safety, questions, the web version |
| `/apps/adukku/` | `apps/adukku/index.html` | Adukku: features, real screens from the web version, privacy |
| `/apps/anyrate/` | `apps/anyrate/index.html` | anyrate: features, how it works, privacy (anyrate copy: plain words, no dashes) |
| `/support/` | `support/index.html` | Help center: questions for every app with a topic filter, contact, Grievance Officer |
| `/trust/` | `trust/index.html` | Trust center: our rules, where each app keeps data, deleting accounts, security, accessibility |
| `/testers/` | `testers/index.html` | What's open for testing and how to join |
| `/company/` | `company/index.html` | About Ariyoo, how we work, the team, working with us |
| `/press/` | `press/index.html` | Press kit: about text, fact sheet, logos, colours, screenshots |
| `/updates/` | `updates/index.html` | News from all our apps, newest first |
| `/legal/` | `legal/index.html` | Site notice: who runs the site, site privacy and terms, and a table of every app's policies |
| `/wayfare/privacy/` | `wayfare/privacy/index.html` | Wayfare privacy policy (the URL given to Google Play) |
| `/wayfare/terms/` | `wayfare/terms/index.html` | Wayfare terms of use |
| `/wayfare/delete-account/` | `wayfare/delete-account/index.html` | Account deletion (the URL given to Google Play) |
| `/legal/twotickets/privacy/` | `legal/twotickets/privacy/index.html` | TwoTickets privacy policy: a copy of `docs/legal/PRIVACY_POLICY.md` in the letterboxd-dating-app repo. Change both together |
| `/legal/twotickets/terms/` | `legal/twotickets/terms/index.html` | TwoTickets terms of service: a copy of `docs/legal/TERMS_OF_SERVICE.md` there. Change both together |
| `/anyrate/privacy/`, `/anyrate/terms/`, `/anyrate/delete-account/` | `anyrate/…/index.html` | anyrate policies |
| `/anyrate/` | `anyrate/` | anyrate web version: an Expo web build copied from the anyrate repo (`app/dist-web`). Talks to the anyrate API on Neon |
| `/adukku/` | `adukku/` | Adukku web version (works on iPhone and Android, installable from the browser): an Expo web build copied from the Forward repo (`npm run build:web` → `dist-web`). Everything stays encrypted in the visitor's browser; no server. Commit a new build with `git add -f apps/corporate-web/adukku` (the repo's .gitignore skips folders named `build`) |
| `/kando/` | `kando/` | TwoTickets web version (iPhone Safari, Add to Home Screen, computers): an Expo web build copied from the letterboxd-dating-app repo (`cd mobile && npm run build:web` → `dist-web`, or the "twotickets-web" file of its "TwoTickets web version" workflow run). Talks to the TwoTickets API on Render, which allows ariyoo.app. Replace the folder whole with each new build (`git add -f apps/corporate-web/kando`) |
| | `404.html` | Not found, with a way back to every app |

`apps.html`, `company.html`, `careers.html`, `press.html`, `contact.html`, `trust.html`, `legal.html`,
`/apps/wayfare/` and `/apps/twotickets/` only forward old or alternative links to the new pages. The
old Wayfare policy pages on `ariyoo-docs.onrender.com` forward here too. `tools/pages.mjs` lists these,
and the pages the apps open for other people (Wayfare's story, live, share, invite and review pages,
and the three web versions), which keep their own look.

## The header and footer

Every information page has the same header, footer and `<head>` lines, kept in `tools/chrome/`
(`head.html`, `header.html`, `footer.html`). To change a menu link, the app launcher or the footer,
edit those files and run:

```bash
node tools/chrome.mjs          # writes them into every page and marks the current section
node tools/chrome.mjs --check  # the unit tests run this: fails if a page is out of date
```

When a policy changes, update its effective date and tell users in the app. The one contact address
is support@ariyoo.app.

## Adding a new app

1. Copy `apps/adukku/index.html` to `apps/<name>/index.html` and change the words, colours (add a
   `.theme-<name>` and `.accent-<name>` to `css/site.css`) and screens.
2. Add the app to the launcher and footer in `tools/chrome/header.html` and `footer.html`, then run
   `node tools/chrome.mjs`.
3. Add a tile to `/` and `/apps/`, its questions to `/support/` (with a `data-topic` and a filter
   button), its row to the tables in `/trust/` and `/legal/`, a note to `/updates/`, and its address
   to `sitemap.xml`.
4. Run the checks below.

## Files

| | |
| --- | --- |
| `css/site.css` | All styles: Ariyoo's purple and peach, each app's own colours, light and dark |
| `assets/fonts/` | Inter Tight (headings), served from here. Licence: `OFL.txt` |
| `assets/wayfare/` | Real Wayfare screenshots (from the demo account) |
| `assets/adukku/`, `assets/twotickets/` | Real screens from the web versions (Adukku with a few sample notes) |
| `assets/brand/` | Ariyoo and app marks and icons |
| `assets/og/` | The pictures shown when a link to a page is shared (one per app, and one for Ariyoo) |
| `assets/og-image.png` | The older shared-link picture, still used by the policy pages |
| `.well-known/security.txt` | Where to report a security problem (renew the `Expires` date before the end of 2027) |
| `sitemap.xml`, `robots.txt` | For search engines |

## Preview and checks

```bash
node tools/serve.mjs                 # http://localhost:4000
node --test tests/unit.test.mjs      # every page's structure, header and footer, sitemap, contact address, no outside requests
node tools/check-links.mjs           # every local link and image exists
node tests/e2e.mjs                   # full browser test: every page on desktop, phone and dark mode,
                                     # the app launcher, phone menu and help filter (needs Playwright and the preview server)
```
