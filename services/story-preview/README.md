# Wayfare story link previews (Cloudflare Worker)

`worker.js` sits in front of `ariyoo.app/wayfare/story*` only. It passes the story page through
from Render and swaps its preview tags (`og:title`, `og:description`, `og:image`, the page title)
for the journey's own name, who shared it, dates, counts and its wide cover card. Chats like
WhatsApp read those tags to draw the link card. The card is made by the app (1200 x 630 JPEG,
public bucket `story-cards`, `<share id>.jpg`); without one, Wayfare's own picture shows.

It calls the `get_story_meta` function with the public anon key the story page already uses. The
function answers only while the trip link is on. If anything fails, the page goes out unchanged.

## Set up (Cloudflare dashboard, once)

1. **DNS > Records**: set the `ariyoo.app` record (CNAME to `ariyoo-website.onrender.com`) to
   **Proxied** (orange cloud). A Worker route only runs on proxied records.
2. **SSL/TLS > Overview**: encryption mode **Full** (or Full (strict)); Render serves HTTPS.
3. **Workers & Pages > Create application > Create Worker**: name it `wayfare-story-preview`,
   **Deploy**, then **Edit code**, replace everything with `worker.js`, and **Deploy**.
4. In the Worker, **Settings > Domains & Routes > Add > Route**: zone `ariyoo.app`, route
   `ariyoo.app/wayfare/story*`, then **Add route**.

## Check

```bash
curl -s 'https://ariyoo.app/wayfare/story/?s=<share id>' | grep og:
node --test services/story-preview/worker.test.mjs
```

WhatsApp keeps its own copy of a link's preview for a while; a link sent for the first time after
the setup shows the new card.

## Without Cloudflare: Vercel function + Render rewrite

`vercel/` is the same preview logic as a free Vercel function (project `wayfare-story-preview`,
https://wayfare-story-preview.vercel.app/s/<share id>). It answers with the journey's preview tags
and sends people on to `/wayfare/story/?s=<share id>`. Trip links use `/wayfare/s/<share id>`
(apps/wayfare-mobile/src/config.ts), a path with no file on the site, so a Render rule can apply:

- Render > ariyoo-website > Redirects/Rewrites > Add rule: Source `/wayfare/s/:id`,
  Destination `https://wayfare-story-preview.vercel.app/s/:id`, Action **Rewrite**.
  If Render doesn't fetch an outside address for a Rewrite, use Action **Redirect** instead
  (chats follow it; people pass through vercel.app back to the story page).

Older links (`/wayfare/story/?s=`) keep working, without a card: Render doesn't apply rules where a
file exists, and that page is a file.
