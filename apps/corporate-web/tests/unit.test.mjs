// Checks every page's structure without a browser. Run: node --test tests/unit.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { htmlPages, root, urlOf } from '../tools/pages.mjs';

const EMAIL = 'support@ariyoo.app';
const read = p => readFileSync(join(root, p), 'utf8');
// TwoTickets' policies are still served by its own API; the site notice links to them (a link, nothing loaded).
const LINKED_POLICIES = ['https://reelmates-api-kshi.onrender.com/privacy', 'https://reelmates-api-kshi.onrender.com/terms'];
const MOVED = ['apps.html', 'company.html', 'careers.html', 'press.html', 'contact.html', 'trust.html', 'legal.html',
  // TwoTickets' web version was at /kando for a day; that address forwards to /twotickets/.
  'kando/index.html'];
// Pages the app opens for other people (a shared journey, live location, an invite): small web apps
// with their own look, so they have their own rules below.
const VIEWERS = ['wayfare/story/index.html', 'wayfare/live/index.html', 'wayfare/share/index.html', 'wayfare/invite/index.html',
  // The page the Play reviewer's QR code opens: hands the reviewer to the app's email sign-in.
  'wayfare/review/index.html',
  // anyrate's web version: an Expo web build (source in the anyrate repo), with its own look and scripts.
  'anyrate/index.html',
  // Adukku's web version: an Expo web build (source in the Forward repo, npm run build:web).
  'adukku/index.html',
  // TwoTickets' web version at /twotickets: an Expo web build (source in the letterboxd-dating-app repo,
  // mobile/: npm run build:web), one copy of its page per screen, plus the Google sign-in return page.
  ...htmlPages('twotickets')];
const pages = htmlPages().filter(p => !MOVED.includes(p) && !VIEWERS.includes(p));

test('the pages Google Play needs exist', () => {
  for (const url of ['/', '/wayfare/', '/wayfare/privacy/', '/wayfare/terms/', '/wayfare/delete-account/', '/support/', '/legal/']) {
    assert.ok(pages.some(p => urlOf(p) === url), `missing ${url}`);
  }
});

test('every page has a title, description, canonical address, one h1, the header and the footer', () => {
  for (const p of pages) {
    const h = read(p);
    assert.match(h, /<title>[^<]{5,}<\/title>/, p);
    assert.match(h, /<meta name="description" content="[^"]{20,}">/, p);
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, `${p}: one h1`);
    assert.match(h, /<header class="site-header">/, p);
    assert.match(h, /<footer class="site-footer">/, p);
    if (p !== '404.html') assert.ok(h.includes(`<link rel="canonical" href="https://ariyoo.app${urlOf(p)}">`), `${p}: canonical`);
  }
});

test('one contact address everywhere, and no old or placeholder ones', () => {
  for (const p of htmlPages()) {
    const h = read(p);
    if (!MOVED.includes(p) && !VIEWERS.includes(p)) assert.ok(h.includes(EMAIL), `${p}: shows ${EMAIL}`);
    assert.doesNotMatch(h, /amalprasadappu|@gmail\.com|@test\.com|example\.com|ariyoo-docs\.onrender\.com/, p);
  }
});

test('nothing is loaded from other sites, and no scripts at all', () => {
  for (const p of pages) {
    const h = read(p);
    assert.doesNotMatch(h, /<script/i, p);
    for (const [tag, attr, ref] of h.matchAll(/<(\w+)[^>]*\s(src|href)="(https?:[^"]+)"/g).map(m => [m[1], m[2], m[3]])) {
      if (tag === 'a' && attr === 'href' && LINKED_POLICIES.includes(ref)) continue;
      assert.ok(ref.startsWith('https://ariyoo.app/'), `${p}: outside link in src/href ${ref}`);
    }
  }
});

test('the home page names all three apps with their timing; only Wayfare has its own page', () => {
  const h = read('index.html');
  assert.match(h, /Wayfare[\s\S]*Version 0\.9 · December 2026/);
  assert.match(h, /TwoTickets[\s\S]*Early 2027/);
  assert.match(h, /Ariyoo[\s\S]*2027 · Our flagship/);
  assert.ok(!pages.some(p => /twotickets|ariyoo-app/.test(p)));
});

test('the Wayfare policies say who runs Wayfare and how to reach the Grievance Officer', () => {
  for (const p of ['wayfare/privacy/index.html', 'wayfare/terms/index.html', 'wayfare/delete-account/index.html']) {
    const h = read(p);
    assert.ok(h.includes('app.ariyoo.wayfare'), `${p}: app id`);
    assert.ok(h.includes(EMAIL), `${p}: contact`);
  }
  assert.match(read('wayfare/privacy/index.html'), /Grievance Officer[\s\S]*Data Protection Board of India/);
  assert.match(read('wayfare/delete-account/index.html'), /Delete account[\s\S]*What is deleted/);
});

test('old addresses forward to the new pages', () => {
  for (const p of MOVED) assert.match(read(p), /<meta http-equiv="refresh" content="0; url=\/[a-z/-]*">/, p);
});

test('the site does not talk about how the apps are made (no AI wording)', () => {
  for (const p of htmlPages()) assert.doesNotMatch(read(p).replace(/AI-made images/g, ''), /\bAI\b|artificial intelligence|vibe ?cod/i, p);
});

test('the pages the app shares load everything from ariyoo.app', () => {
  for (const p of VIEWERS) {
    const h = read(p);
    assert.match(h, /<title>[^<]{5,}<\/title>/, p);
    for (const [, src] of h.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) assert.ok(src.startsWith(p.startsWith('anyrate/') ? '/anyrate/_expo/' : p.startsWith('adukku/') ? '/adukku/' : p.startsWith('twotickets/') ? '/twotickets/' : '/wayfare/web/'), `${p}: script ${src}`);
    for (const [, href] of h.matchAll(/<link[^>]*\shref="([^"]+)"/g)) assert.ok(href.startsWith('/'), `${p}: loads ${href}`);
    for (const [, src] of h.matchAll(/\ssrc="(https?:[^"]+)"/g)) assert.fail(`${p}: loads ${src}`);
  }
});
