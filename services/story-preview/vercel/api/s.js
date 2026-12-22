// Wayfare trip link previews without Cloudflare (Vercel function, free plan).
//
// ariyoo.app is a static site on Render, so it can't give each trip link its own preview tags.
// Render forwards ariyoo.app/wayfare/s/<share id> here (a rewrite rule on the ariyoo-website site).
// This answers with that journey's preview tags (name, who shared it, dates, counts and the wide
// cover card the app made), which chats like WhatsApp read, and sends people straight on to the
// normal story page, ariyoo.app/wayfare/story/?s=<share id>. Same logic as ../worker.js.

const SUPABASE_URL = 'https://ujtylwimukufmbungnju.supabase.co';
// The public "anon" key the story page itself uses (apps/corporate-web/wayfare/web/wayfare-config.js).
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVqdHlsd2ltdWt1Zm1idW5nbmp1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3MTczMjQsImV4cCI6MjEwNjI5MzMyNH0.CJPE_jPoEHbu0UC9GxYyAlk0IkxPZCSBjem26X3mj1w';
const DEFAULT_IMAGE = 'https://ariyoo.app/assets/og-image.png';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateRange(start, end) {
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
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

function previewTags(meta) {
  const title = String(meta.title || 'A Wayfare journey').slice(0, 120);
  const where = [meta.destination, dateRange(meta.starts_on, meta.ends_on)].filter(Boolean).join(' · ');
  const counts = [meta.moments ? plural(Number(meta.moments), 'moment') : '', meta.photos ? plural(Number(meta.photos), 'photo') : ''].filter(Boolean).join(', ');
  const description = [String(meta.author || 'A Wayfare traveller') + '’s journey', where, counts].filter(Boolean).join(' · ').slice(0, 300);
  const card = typeof meta.card === 'string' && /^[A-Za-z0-9_-]{8,64}\.jpg(\?v=\d+)?$/.test(meta.card) ? meta.card : null;
  return { title: title + ' · Wayfare', description, image: card ? SUPABASE_URL + '/storage/v1/object/public/story-cards/' + card : DEFAULT_IMAGE };
}

module.exports = async function handler(req, res) {
  const id = String((req.query && (req.query.id || req.query.s)) || '');
  const page = 'https://ariyoo.app/wayfare/story/?s=' + encodeURIComponent(id);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    res.statusCode = 302;
    res.setHeader('Location', 'https://ariyoo.app/wayfare/story/');
    return res.end();
  }
  let meta = null;
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/get_story_meta', {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_share_id: id }),
      signal: AbortSignal.timeout(4000),
    });
    if (r.ok) meta = await r.json();
  } catch {
    meta = null;
  }
  const t = meta && typeof meta === 'object' ? previewTags(meta) : { title: 'A Wayfare journey', description: 'A travel journey shared from Wayfare, day by day.', image: DEFAULT_IMAGE };
  const link = 'https://ariyoo.app/wayfare/s/' + encodeURIComponent(id);
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + esc(t.title) + '</title>'
    + '<meta name="robots" content="noindex">'
    + '<meta name="description" content="' + esc(t.description) + '">'
    + '<meta property="og:type" content="article"><meta property="og:site_name" content="Wayfare">'
    + '<meta property="og:title" content="' + esc(t.title) + '">'
    + '<meta property="og:description" content="' + esc(t.description) + '">'
    + '<meta property="og:image" content="' + esc(t.image) + '">'
    + '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
    + '<meta property="og:url" content="' + esc(link) + '">'
    + '<meta name="twitter:card" content="summary_large_image">'
    + '<meta http-equiv="refresh" content="0;url=' + esc(page) + '">'
    + '</head><body><p><a href="' + esc(page) + '">Open the journey</a></p>'
    + '<script>location.replace(' + JSON.stringify(page) + ')</script></body></html>';
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // A few minutes, so a new cover or a stopped link shows soon (chats keep their own copy anyway).
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
  res.end(html);
};
