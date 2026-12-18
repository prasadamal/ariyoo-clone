// Checks every page's structure without a browser. Run: node --test tests/unit.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { htmlPages, infoPages, MOVED, root, urlOf, VIEWERS } from '../tools/pages.mjs';

const EMAIL = 'support@ariyoo.app';
const read = p => readFileSync(join(root, p), 'utf8');
// MOVED (old addresses that forward) and VIEWERS (pages the apps open, and the apps' web versions) are listed,
// with the reason for each, in tools/pages.mjs. Every other page is an information page.
const pages = infoPages();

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

test('nothing is loaded from other sites, and no scripts (only facts for search engines)', () => {
  for (const p of pages) {
    const h = read(p);
    // The home page carries a JSON-LD block (who we are, for search engines). It is data, not a script that runs.
    assert.doesNotMatch(h.replace(/<script type="application\/ld\+json">[^<]*<\/script>/g, ''), /<script/i, p);
    for (const [, ref] of h.matchAll(/\s(?:src|href)="(https?:[^"]+)"/g)) {
      assert.ok(ref.startsWith('https://ariyoo.app/'), `${p}: outside link in src/href ${ref}`);
    }
  }
});

test('the home page names every app with its timing, and each app has its own page', () => {
  const h = read('index.html');
  assert.match(h, /Wayfare[\s\S]*Version 0\.9 · December 2026/);
  assert.match(h, /TwoTickets[\s\S]*Early 2027/);
  assert.match(h, /Adukku[\s\S]*anyrate/);
  assert.match(h, /2027<\/time><h3>Ariyoo<\/h3><p>Our flagship app/);
  for (const url of ['/apps/', '/wayfare/', '/twotickets/', '/apps/adukku/', '/apps/anyrate/']) {
    assert.ok(pages.some(p => urlOf(p) === url), `missing ${url}`);
    assert.ok(h.includes(`href="${url}"`), `home links to ${url}`);
  }
});

test('the hub pages exist: help, trust, company, press, updates and testing', () => {
  for (const url of ['/support/', '/trust/', '/company/', '/press/', '/updates/', '/testers/']) assert.ok(pages.some(p => urlOf(p) === url), `missing ${url}`);
  assert.match(read('trust/index.html'), /Grievance Officer/);
  assert.match(read('support/index.html'), /Grievance Officer/);
  assert.ok(existsSync(join(root, '.well-known/security.txt')), 'security.txt');
});

test('every page has the same header and footer (node tools/chrome.mjs to update them)', () => {
  const r = spawnSync(process.execPath, [join(root, 'tools/chrome.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('every page in the sitemap exists, and every information page is in it', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>https:\/\/ariyoo\.app(\/[^<]*)<\/loc>/g)].map(m => m[1]);
  for (const u of urls) assert.ok(htmlPages().some(p => urlOf(p) === u), `sitemap lists missing ${u}`);
  for (const p of pages) if (p !== '404.html') assert.ok(urls.includes(urlOf(p)), `${urlOf(p)} not in sitemap`);
});

test('link previews: every page names an image that exists', () => {
  for (const p of pages) {
    const m = read(p).match(/<meta property="og:image" content="https:\/\/ariyoo\.app(\/[^"]+)">/);
    if (p === '404.html') continue;
    assert.ok(m, `${p}: og:image`);
    assert.ok(existsSync(join(root, m[1])), `${p}: ${m[1]} exists`);
  }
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

test('the TwoTickets policies are on ariyoo.app and the site notice links to them', () => {
  const privacy = read('legal/twotickets/privacy/index.html'), terms = read('legal/twotickets/terms/index.html');
  assert.match(privacy, /Settings → Delete account[\s\S]*18\+/);
  assert.match(terms, /zero tolerance for objectionable content/);
  assert.match(terms, /Settings → Delete account/);
  assert.doesNotMatch(terms + privacy, /Profile → Delete account/);
  const notice = read('legal/index.html');
  assert.ok(notice.includes('href="/legal/twotickets/privacy/"') && notice.includes('href="/legal/twotickets/terms/"'));
  assert.doesNotMatch(notice, /onrender\.com/);
});

test('old addresses forward to the new pages', () => {
  for (const p of MOVED) assert.match(read(p), /<meta http-equiv="refresh" content="0; url=\/[a-z/-]*">/, p);
  assert.match(read('apps.html'), /url=\/apps\//);
  assert.match(read('trust.html'), /url=\/trust\//);
  assert.match(read('contact.html'), /url=\/support\//);
});

test('the site does not talk about how the apps are made (no AI wording)', () => {
  for (const p of htmlPages()) assert.doesNotMatch(read(p).replace(/AI-made images/g, ''), /\bAI\b|artificial intelligence|vibe ?cod/i, p);
});

test('the pages the app shares load everything from ariyoo.app', () => {
  for (const p of VIEWERS) {
    const h = read(p);
    assert.match(h, /<title>[^<]{5,}<\/title>/, p);
    for (const [, src] of h.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) assert.ok(src.startsWith(p.startsWith('anyrate/') ? '/anyrate/_expo/' : p.startsWith('adukku/') ? '/adukku/' : p.startsWith('kando/') ? '/kando/' : '/wayfare/web/'), `${p}: script ${src}`);
    for (const [, href] of h.matchAll(/<link[^>]*\shref="([^"]+)"/g)) assert.ok(href.startsWith('/'), `${p}: loads ${href}`);
    for (const [, src] of h.matchAll(/\ssrc="(https?:[^"]+)"/g)) assert.fail(`${p}: loads ${src}`);
  }
});
