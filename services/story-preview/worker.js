// Wayfare story link previews (Cloudflare Worker on ariyoo.app/wayfare/story*).
//
// ariyoo.app is a static site (Render), so every story link gets the same HTML. Chats like WhatsApp
// read the page's og: tags without running its script, so they would show the same picture for
// every trip. This program sits in front of the story page only: it passes the page through and
// swaps the preview tags for that journey's name, who shared it, dates, counts and its wide cover
// card (made by the app, kept public at story-cards/<share id>.jpg). Nothing else changes, and
// when anything fails the page goes out exactly as Render sent it.
//
// It reads get_story_meta, which answers only while the trip link is on. The key below is the
// public "anon" key the story page itself uses (apps/corporate-web/wayfare/web/wayfare-config.js).

const SUPABASE_URL = 'https://ujtylwimukufmbungnju.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVqdHlsd2ltdWt1Zm1idW5nbmp1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3MTczMjQsImV4cCI6MjEwNjI5MzMyNH0.CJPE_jPoEHbu0UC9GxYyAlk0IkxPZCSBjem26X3mj1w';
const DEFAULT_IMAGE = 'https://ariyoo.app/assets/og-image.png';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "5–6 Dec 2026", "28 Dec 2026 – 2 Jan 2027", "5 Dec 2026", or "". */
export function dateRange(start, end) {
  const parse = d => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) ? { y: +d.slice(0, 4), m: +d.slice(5, 7) - 1, d: +d.slice(8, 10) } : null);
  const a = parse(start);
  const b = parse(end) || a;
  if (!a) return '';
  const full = x => x.d + ' ' + MONTHS[x.m] + ' ' + x.y;
  if (b.y === a.y && b.m === a.m && b.d === a.d) return full(a);
  if (b.y === a.y && b.m === a.m) return a.d + '–' + b.d + ' ' + MONTHS[a.m] + ' ' + a.y;
  if (b.y === a.y) return a.d + ' ' + MONTHS[a.m] + ' – ' + full(b);
  return full(a) + ' – ' + full(b);
}

const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

/** The preview tags for one journey, from get_story_meta's answer. */
export function previewTags(meta, pageUrl) {
  const title = String(meta.title || 'A Wayfare journey').slice(0, 120);
  const where = [meta.destination, dateRange(meta.starts_on, meta.ends_on)].filter(Boolean).join(' · ');
  const counts = [meta.moments ? plural(Number(meta.moments), 'moment') : '', meta.photos ? plural(Number(meta.photos), 'photo') : ''].filter(Boolean).join(', ');
  const description = [String(meta.author || 'A Wayfare traveller') + '’s journey', where, counts].filter(Boolean).join(' · ').slice(0, 300);
  const card = typeof meta.card === 'string' && /^[A-Za-z0-9_-]{8,64}\.jpg(\?v=\d+)?$/.test(meta.card) ? meta.card : null;
  return {
    title: title + ' · Wayfare',
    description,
    image: card ? SUPABASE_URL + '/storage/v1/object/public/story-cards/' + card : DEFAULT_IMAGE,
    url: pageUrl,
  };
}

async function storyMeta(share, ctx) {
  const cache = caches.default;
  const key = new Request('https://ariyoo.app/__story-meta/' + share);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/get_story_meta', {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_share_id: share }),
  });
  if (!res.ok) return null;
  const meta = await res.json();
  // A few minutes, so a new cover or a stopped link shows soon; chats keep their own copy anyway.
  // A link with no story yet (still uploading when the chat looks) is kept only briefly.
  const maxAge = meta ? 300 : 30;
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + maxAge } })));
  return meta;
}

class SetContent {
  constructor(value) {
    this.value = value;
  }
  element(el) {
    el.setAttribute('content', this.value);
  }
}

class SetTitle {
  constructor(value) {
    this.value = value;
  }
  element(el) {
    el.setInnerContent(this.value);
  }
}

class AddTags {
  constructor(url) {
    this.url = url;
  }
  element(el) {
    el.append('<meta property="og:url" content="' + this.url.replace(/[&"<>]/g, c => '&#' + c.charCodeAt(0) + ';') + '" />', { html: true });
  }
}

export default {
  async fetch(request, env, ctx) {
    const page = await fetch(request);
    try {
      const url = new URL(request.url);
      const share = url.searchParams.get('s') || url.searchParams.get('id') || '';
      const type = page.headers.get('content-type') || '';
      if (!url.pathname.startsWith('/wayfare/story') || !page.ok || !type.includes('text/html') || !/^[A-Za-z0-9_-]{8,64}$/.test(share)) return page;
      const meta = await storyMeta(share, ctx);
      if (!meta || typeof meta !== 'object') return page;
      const tags = previewTags(meta, 'https://ariyoo.app/wayfare/story/?s=' + encodeURIComponent(share));
      return new HTMLRewriter()
        .on('meta[property="og:title"]', new SetContent(tags.title))
        .on('meta[property="og:description"]', new SetContent(tags.description))
        .on('meta[name="description"]', new SetContent(tags.description))
        .on('meta[property="og:image"]', new SetContent(tags.image))
        .on('title', new SetTitle(tags.title))
        .on('head', new AddTags(tags.url))
        .transform(page);
    } catch {
      return page;
    }
  },
};
