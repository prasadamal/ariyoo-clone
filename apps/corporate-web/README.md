# Ariyoo website (ariyoo.app)

Plain HTML and one stylesheet, in Wayfare's look: no framework, no build step, no cookies and nothing
loaded from other sites. The site's own pages have no JavaScript (only the not-found page has one small
script); the pages Wayfare shares (`/wayfare/story`, `live`, `invite`) and the apps' web versions do. Hosted on Render (static site `ariyoo-website`, deploys
from `main`), with the domain on Cloudflare.

## Pages

| Address | File | What it is |
| --- | --- | --- |
| `/` | `index.html` | Ariyoo: Wayfare, TwoTickets, Ariyoo (2027), about us |
| `/wayfare/` | `wayfare/index.html` | Wayfare: features, real screenshots, testing, policy links |
| `/wayfare/privacy/` | `wayfare/privacy/index.html` | Wayfare privacy policy (the URL given to Google Play) |
| `/wayfare/terms/` | `wayfare/terms/index.html` | Wayfare terms of use |
| `/wayfare/app/` | `wayfare/app/` | Wayfare in the browser (iPhone, Add to Home Screen, computers): a build copied from `apps/wayfare-mobile` (`npm run build:web` → `dist-web`; `apps/wayfare-mobile/WEB.md`). Replace the folder whole, never edit it here |
| `/control/` | `control/` | Control: the owner's one page for Wayfare and TwoTickets (an account on Wayfare's admin list; not linked, not in search). People, reports, films and posters, the day's ten, notifications, numbers, a log. Plain modules, no build; both servers check every request themselves. How it works: "Control" in `docs/state-machines/WAYFARE.md` |
| `/wayfare/admin/` | `wayfare/admin/index.html` | Wayfare admin page, for its owner (an account on the admin list; not linked, not in search): numbers, feedback, reports, the banner and notifications. Plain HTML, no build |
| `/wayfare/google/` | `wayfare/google/index.html` | Where Google sends people after signing in to Wayfare in the browser; hands the answer to the app. Its address is registered in Google Cloud: don't move it (`apps/wayfare-mobile/store/GOOGLE_SIGN_IN.md`, section 6) |
| `/wayfare/delete-account/` | `wayfare/delete-account/index.html` | Account deletion (the URL given to Google Play) |
| `/anyrate/` | `anyrate/` | anyrate web version: an Expo web build copied from the anyrate repo (`app/dist-web`). Talks to the anyrate API on Neon |
| `/adukku/` | `adukku/` | Adukku web version (works on iPhone and Android, installable from the browser): an Expo web build copied from the Forward repo (`npm run build:web` → `dist-web`). Everything stays encrypted in the visitor's browser; no server. Commit a new build with `git add -f apps/corporate-web/adukku` (the repo's .gitignore skips folders named `build`) |
| `/twotickets/` | `twotickets/` | TwoTickets web version (iPhone Safari, Add to Home Screen, computers): an Expo web build copied from the letterboxd-dating-app repo (`cd mobile && npm run build:web` → `dist-web`, or the "twotickets-web" file of its "TwoTickets web version" workflow run). Talks to the TwoTickets API on Supabase, which allows ariyoo.app. Linked from the TwoTickets card on the home page, the 404 page and the site notice. Replace the folder whole with each new build (`git add -f apps/corporate-web/twotickets`) |
| `/twotickets-admin/` | `twotickets-admin/` | TwoTickets admin page, for its owner (needs the admin key; not linked, not in search): copied from the letterboxd-dating-app repo (`npm run build:admin` → `dist-admin`). Replace the folder whole |
| `/kando/` | `kando/index.html` | Old address of the TwoTickets web version: forwards to `/twotickets/` |
| `/support/` | `support/index.html` | Contact, questions, Grievance Officer |
| `/legal/` | `legal/index.html` | Site notice: who runs the site, site privacy and terms, and each app's policies |
| `/legal/twotickets/privacy/` | `legal/twotickets/privacy/index.html` | TwoTickets privacy policy: a copy of `docs/legal/PRIVACY_POLICY.md` in the letterboxd-dating-app repo. Change both together |
| `/legal/twotickets/delete-account/` | `legal/twotickets/delete-account/index.html` | TwoTickets account deletion (the URL given to Google Play) |
| `/legal/twotickets/terms/` | `legal/twotickets/terms/index.html` | TwoTickets terms of service: a copy of `docs/legal/TERMS_OF_SERVICE.md` there. Change both together |
| | `404.html` | Not found. Its one script, `/twotickets/open-link.js` (from the TwoTickets web build), opens TwoTickets screen addresses like `/twotickets/chat/<id>` in the app, so ariyoo.app needs no rewrite rule for them |

`apps.html`, `company.html`, `careers.html`, `press.html`, `contact.html`, `trust.html` and `legal.html`
only forward old links to the new pages. The old Wayfare policy pages on `ariyoo-docs.onrender.com`
forward here too.

Cloudflare can replace email addresses with links that only work through its own script. Each page that
shows one is wrapped in `<!--email_off-->` … `<!--/email_off-->` right inside `<body>`, which switches that
off for the page. Keep the two markers in new pages (a test checks them).

The header and footer are repeated in each page. If you change a menu link or the email address
(support@ariyoo.app), change it in every page (search and replace works well). When a policy
changes, update its effective date and tell users in the app.

| | |
| --- | --- |
| `css/site.css` | All styles: Wayfare's purple, lavender and stone colours, light and dark |
| `assets/wayfare/` | Real app screenshots (from the demo account) |
| `assets/brand/` | Ariyoo, Wayfare and TwoTickets marks |
| `assets/og-image.png` | The picture chat apps show for a link (drawn by `tools/link-pictures.mjs`; no dates in it) |
| `assets/og-wayfare.jpg` | The same for Wayfare's pages: its Google Play banner |

## On launch day

When an app is public on Google Play, one command takes "coming soon" and "closed test" off the pages and links to the app instead (home,
Wayfare's page, shared trips and invites, support):

```bash
node tools/launch-day.mjs wayfare    # or: twotickets, or: meeting (Meet people has opened in TwoTickets)
```

Then run the checks below, look at the pages and merge. It works in any order, and the unit test tries every order, so it
says so when a sentence was changed on its page only.

## Preview and checks

```bash
node tools/serve.mjs                 # http://localhost:4000
node --test tests/unit.test.mjs      # every page's structure, contact address, no outside requests
node tools/check-links.mjs           # every local link and image exists
node tests/e2e.mjs                   # full browser test (needs Playwright and the preview server)
node tests/control.mjs               # the owner's page /control, with made-up servers (needs the same)
```
