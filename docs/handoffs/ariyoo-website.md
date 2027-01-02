# Handoff: Ariyoo website

State on 28 December 2026.

**Repositories.** `prasadamal/ariyoo-clone` holds the Ariyoo website, the TwoTickets website and Wayfare. `prasadamal/letterboxd-dating-app` holds the TwoTickets phone app and backend. This track works in **ariyoo-clone**, `apps/corporate-web`.

**Scope.** ariyoo.app: home, Wayfare's and TwoTickets' information and policy pages, support, legal. Not in scope: the TwoTickets web app (`docs/handoffs/twotickets.md`).

## Architecture

- Plain HTML and one stylesheet (`css/site.css`). No framework, no build step, no cookies, nothing loaded from other sites. Read `apps/corporate-web/README.md` first: it lists every page.
- Render static site `ariyoo-website`, deployed from `main` by itself. Domain at Cloudflare. **A merge is a release.**
- `wayfare/story`, `wayfare/live`, `wayfare/invite`: pages that Wayfare shares. They read Wayfare's Supabase project.
- `twotickets/`, `twotickets-admin/`, `wayfare/app/`, `adukku/`, `anyrate/`: copied builds. Don't edit them here.
- `wayfare/google/index.html`: its address is registered at Google. Don't move it.

## Decisions

- Header and footer are repeated in each page: change them everywhere.
- Keep the `email_off` markers around every page's body; a test checks them.
- TwoTickets' privacy and terms pages are copies of `docs/legal/*.md` in letterboxd-dating-app. Change both together, and the effective date.
- Both stores stand at the top of the home page and Wayfare's page as "Coming soon to" (31 December 2026, the owner's wish): plain plates without links, not the stores' own badges, which are for apps one can install.
- "Coming soon" and "closed test" stay on the pages until an app is public on Google Play. Then one command changes them: `node tools/launch-day.mjs wayfare`, `twotickets` or `meeting`.
- Render reads no headers from the repository; they are set in its dashboard.

## Tests

In `apps/corporate-web`: `node --test tests/unit.test.mjs`, `node tools/check-links.mjs`, and `node tests/e2e.mjs` and `node tests/control.mjs` (the owner's page) with `node tools/serve.mjs` running. `.github/workflows/corporate-site.yml` runs them in Chromium, Firefox and WebKit on every pull request. The last site change was merged on 27 December, with all checks passing.

## Known issues

- Nobody has set the protective headers in Render's dashboard yet (owner only).
- Wayfare trip links show no preview of their own in chats. Branch `claude/wayfare-story-short-links` has short links that do (`/wayfare/s/<id>`); its app change waits for the owner.
- TwoTickets' web version asks search engines to leave it out while it is being tested, on purpose.

## Settings

No secrets in this folder. Wayfare's public Supabase address and key are in the shared pages. Contact address on all pages: support@ariyoo.app.

## Next steps

1. Pull request #106 (draft): TwoTickets' privacy page for quick updates. It belongs to the TwoTickets track, but changes a page here. It has to be live before testers get TwoTickets build 17 or newer. Set the effective date, and merge only when the owner says so.
2. Help the owner set the headers in Render.
3. Launch day, per app: run the command above, the checks, look at the pages, ask, merge.
