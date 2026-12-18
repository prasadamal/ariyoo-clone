# Ariyoo website (ariyoo.app)

Plain HTML and one stylesheet, in Wayfare's look: no framework, no build step, no JavaScript, no
cookies and nothing loaded from other sites. Hosted on Render (static site `ariyoo-website`, deploys
from `main`), with the domain on Cloudflare.

## Pages

| Address | File | What it is |
| --- | --- | --- |
| `/` | `index.html` | Ariyoo: Wayfare (December 2026), TwoTickets (early 2027), Ariyoo (2027), about us |
| `/wayfare/` | `wayfare/index.html` | Wayfare: features, real screenshots, testing, policy links |
| `/wayfare/privacy/` | `wayfare/privacy/index.html` | Wayfare privacy policy (the URL given to Google Play) |
| `/wayfare/terms/` | `wayfare/terms/index.html` | Wayfare terms of use |
| `/wayfare/delete-account/` | `wayfare/delete-account/index.html` | Account deletion (the URL given to Google Play) |
| `/anyrate/` | `anyrate/` | anyrate web version: an Expo web build copied from the anyrate repo (`app/dist-web`, built with no `EXPO_PUBLIC_API_URL`). Talks to the anyrate API on Neon through two Render rewrites set in the dashboard: `/anyrate/api/*` and `/anyrate/best/*` (search pages such as "best places in Kerala") to the API's `/*` and `/best/*`. Commit a new build with `git add -f apps/corporate-web/anyrate` (its fonts sit in a `node_modules` folder, which .gitignore skips; `tools/serve.mjs` won't serve them either, so the app spins there but works on Render) |
| `/adukku/` | `adukku/` | Adukku web version (works on iPhone and Android, installable from the browser): an Expo web build copied from the Forward repo (`npm run build:web` → `dist-web`). Everything stays encrypted in the visitor's browser; no server. Commit a new build with `git add -f apps/corporate-web/adukku` (the repo's .gitignore skips folders named `build`) |
| `/kando/` | `kando/` | TwoTickets web version (iPhone Safari, Add to Home Screen, computers): an Expo web build copied from the letterboxd-dating-app repo (`cd mobile && npm run build:web` → `dist-web`, or the "twotickets-web" file of its "TwoTickets web version" workflow run). Talks to the TwoTickets API on Render, which allows ariyoo.app. Linked from the TwoTickets card on the home page, the 404 page and the site notice. Replace the folder whole with each new build (`git add -f apps/corporate-web/kando`) |
| `/support/` | `support/index.html` | Contact, questions, Grievance Officer |
| `/legal/` | `legal/index.html` | Site notice: who runs the site, site privacy and terms, and each app's policies |
| `/legal/twotickets/privacy/` | `legal/twotickets/privacy/index.html` | TwoTickets privacy policy: a copy of `docs/legal/PRIVACY_POLICY.md` in the letterboxd-dating-app repo. Change both together |
| `/legal/twotickets/terms/` | `legal/twotickets/terms/index.html` | TwoTickets terms of service: a copy of `docs/legal/TERMS_OF_SERVICE.md` there. Change both together |
| | `404.html` | Not found |

`apps.html`, `company.html`, `careers.html`, `press.html`, `contact.html`, `trust.html` and `legal.html`
only forward old links to the new pages. The old Wayfare policy pages on `ariyoo-docs.onrender.com`
forward here too.

The header and footer are repeated in each page. If you change a menu link or the email address
(support@ariyoo.app), change it in every page (search and replace works well). When a policy
changes, update its effective date and tell users in the app.

| | |
| --- | --- |
| `css/site.css` | All styles: Wayfare's purple, lavender and stone colours, light and dark |
| `assets/wayfare/` | Real app screenshots (from the demo account) |
| `assets/brand/` | Ariyoo, Wayfare and TwoTickets marks |
| `assets/og-image.png` | The picture shown when a link is shared |

## Preview and checks

```bash
node tools/serve.mjs                 # http://localhost:4000
node --test tests/unit.test.mjs      # every page's structure, contact address, no outside requests
node tools/check-links.mjs           # every local link and image exists
node tests/e2e.mjs                   # full browser test (needs Playwright and the preview server)
```
