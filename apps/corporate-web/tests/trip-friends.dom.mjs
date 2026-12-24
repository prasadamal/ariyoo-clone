// Runs the real story page and wayfare-friends.js in jsdom with a fake Supabase (trip friends).
// Not part of CI (needs jsdom): cd apps/corporate-web && npm i --no-save jsdom@24 && node --test tests/trip-friends.dom.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM, ResourceLoader } from 'jsdom';

const WEB = new URL('../wayfare', import.meta.url).pathname;
const html = readFileSync(WEB + '/story/index.html', 'utf8');
const config = readFileSync(WEB + '/web/wayfare-config.js', 'utf8');
const friends = readFileSync(WEB + '/web/wayfare-friends.js', 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).pop();

const STORY = (on, extra = []) => ({
  trip: { title: 'Goa', destination: 'Goa', starts_on: '2026-12-28', ends_on: '2027-01-01' },
  author: 'Amal', cover: null, friends_can_ask: on,
  moments: [
    { id: 'e-owner', recorded_at: '2026-12-28T13:40:00Z', body: 'Sunset', mood: null, place_name: null, by: null, photos: [] },
    { id: 'e-fern', recorded_at: '2026-12-28T15:00:00Z', body: 'Fish thali', mood: null, place_name: null, by: 'Fern', photos: [] },
    ...extra,
  ],
});

async function page({ story = STORY(false), session = null, access = null, ua, hash = '', handlers = {} } = {}) {
  const calls = [];
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
    url: 'https://ariyoo.app/wayfare/story/?s=share-goa-1' + hash, runScripts: 'outside-only', pretendToBeVisual: true,
    resources: new ResourceLoader({ userAgent: ua || 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36' }),
  });
  const w = dom.window;
  if (session) w.localStorage.setItem('wayfare_web_session_v1', JSON.stringify(session));
  let reloaded = 0, navigated = null;
  w.wayfareTest = { reload: () => { reloaded++; }, go: u => { navigated = u; } };
  w.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    const key = (opts.method || 'GET') + ' ' + u.pathname;
    const body = opts.body && typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
    calls.push({ key, url: u, body, headers: opts.headers || {} });
    const ok = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => (j == null ? '' : JSON.stringify(j)) });
    if (handlers[key]) return handlers[key](body, u, ok);
    if (key === 'POST /rest/v1/rpc/get_trip_story') return ok(story);
    if (key === 'POST /rest/v1/rpc/story_access') return ok(access);
    if (key === 'GET /auth/v1/user') return ok({ id: 'u-fern', email: 'fern@example.com' });
    if (key === 'GET /rest/v1/entries') return ok([{ id: 'e-fern', body: 'Fish thali' }]);
    return ok(null);
  };
  w.confirm = () => true;
  w.alert = () => undefined;
  const src = friends
    .replace("location.reload();", 'window.wayfareTest.reload();').replaceAll('location.reload()', 'window.wayfareTest.reload()')
    .replace("location.href = cfg.supabaseUrl", 'window.wayfareTest.go(cfg.supabaseUrl');
  const fixed = src.replace("+ '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(back);", "+ '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(back));");
  w.eval(config);
  w.eval(fixed);
  w.eval(inline);
  await new Promise(r => setTimeout(r, 60));
  const doc = w.document;
  return { w, doc, calls, text: () => (doc.getElementById('trip-friends') || {}).textContent || '', get reloaded() { return reloaded; }, get navigated() { return navigated; },
    tick: () => new Promise(r => setTimeout(r, 40)) };
}
const SESSION = { access_token: 't', refresh_token: 'r', expires_at: Date.now() + 3600e3 };

test('switch off, signed out: the page is as before', async () => {
  const p = await page();
  assert.equal(p.text().trim(), '');
  assert.equal(p.doc.querySelector('.tf-add'), null);
  assert.ok(!p.calls.some(c => c.key.includes('story_access')), 'no sign-in calls for a plain visitor');
});

test('a friend\'s moment says whose it is', async () => {
  const p = await page();
  const fern = p.doc.querySelector('article[data-id="e-fern"] time');
  assert.match(fern.textContent, /by Fern/);
  assert.doesNotMatch(p.doc.querySelector('article[data-id="e-owner"] time').textContent, /by /);
});

test('switch on: one quiet line, at the end, before the Wayfare box', async () => {
  const p = await page({ story: STORY(true) });
  assert.match(p.text(), /Were you on this trip\? Add your moments/);
  const box = p.doc.getElementById('trip-friends');
  assert.equal(box.nextElementSibling.className, 'cta');
  assert.equal(p.doc.querySelector('.hero #trip-friends'), null, 'nothing at the top');
  p.doc.querySelector('#trip-friends button').click();
  assert.match(p.navigated, /\/auth\/v1\/authorize\?provider=google&redirect_to=https%3A%2F%2Fariyoo.app%2Fwayfare%2Fstory%2F%3Fs%3Dshare-goa-1$/);
});

test('inside WhatsApp the line explains how to sign in instead', async () => {
  const p = await page({ story: STORY(true), ua: 'Mozilla/5.0 (Linux; Android 14; wv) WhatsApp/2.24' });
  p.doc.querySelector('#trip-friends button').click();
  assert.equal(p.navigated, null);
  assert.match(p.text(), /Open the link in Chrome or Safari/);
});

test('coming back from Google stores the sign-in and clears it from the address', async () => {
  const p = await page({ story: STORY(true), access: { status: 'none', can_ask: true, username: 'fern' }, hash: '#access_token=abc&refresh_token=def&expires_in=3600&token_type=bearer' });
  assert.equal(p.w.location.hash, '');
  assert.equal(JSON.parse(p.w.localStorage.getItem('wayfare_web_session_v1')).access_token, 'abc');
  assert.match(p.text(), /Ask Amal/);
  assert.match(p.text(), /fern@example.com/, 'shows which Google account, to catch the wrong one');
});

test('asking: one tap, then a quiet waiting line', async () => {
  const p = await page({ story: STORY(true), session: SESSION, access: { status: 'none', can_ask: true, username: 'fern' },
    handlers: { 'POST /rest/v1/rpc/request_trip_edit': (b, u, ok) => ok('pending') } });
  const ask = [...p.doc.querySelectorAll('#trip-friends button')].find(b => b.textContent === 'Ask Amal');
  ask.click(); ask.click();
  await p.tick();
  assert.equal(p.calls.filter(c => c.key.includes('request_trip_edit')).length, 1, 'a double tap asks once');
  assert.match(p.text(), /Asked Amal\. Add shows up here once Amal says yes\./);
});

test('waiting, Not now, switched off and link off', async () => {
  let p = await page({ story: STORY(true), session: SESSION, access: { status: 'pending' } });
  assert.match(p.text(), /Asked Amal/);
  p = await page({ story: STORY(true), session: SESSION, access: { status: 'declined', can_ask: false } });
  assert.doesNotMatch(p.text(), /Ask|Add/);
  assert.equal(p.doc.querySelector('.tf-add'), null);
  p = await page({ story: STORY(false), session: SESSION, access: { status: 'none', can_ask: false } });
  assert.doesNotMatch(p.text(), /Ask|Were you/);
  p = await page({ story: null, session: SESSION });
  assert.equal(p.text().trim(), '');
});

test('allowed: a small Add button, Edit and Delete only on her own moment', async () => {
  const p = await page({ story: STORY(false), session: SESSION, access: { status: 'allowed', trip_id: 'trip-1', username: 'fern' } });
  await p.tick();
  assert.ok(p.doc.querySelector('.tf-add'));
  assert.ok(p.doc.querySelector('article[data-id="e-fern"] .tf-own'));
  assert.equal(p.doc.querySelector('article[data-id="e-owner"] .tf-own'), null);
});

test('adding a moment: her own user id, saved once even with two taps, then the page reloads', async () => {
  const p = await page({ story: STORY(false), session: SESSION, access: { status: 'allowed', trip_id: 'trip-1', username: 'fern' } });
  await p.tick();
  p.doc.querySelector('.tf-add').click();
  p.doc.querySelector('.tf-sheet textarea').value = 'Bebinca in Panjim';
  const save = p.doc.querySelector('.tf-sheet .tf-btn');
  save.click(); save.click();
  await p.tick();
  const posts = p.calls.filter(c => c.key === 'POST /rest/v1/entries');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.user_id, 'u-fern');
  assert.equal(posts[0].body.trip_id, 'trip-1');
  assert.equal(p.reloaded, 1);
});

test('a retry after a lost answer reuses the same moment id', async () => {
  let n = 0;
  const p = await page({ story: STORY(false), session: SESSION, access: { status: 'allowed', trip_id: 'trip-1' },
    handlers: { 'POST /rest/v1/entries': (b, u, ok) => (n++ === 0 ? Promise.reject(new TypeError('network')) : ok({ code: '23505' }, 409)) } });
  await p.tick();
  p.doc.querySelector('.tf-add').click();
  p.doc.querySelector('.tf-sheet textarea').value = 'Hello';
  p.doc.querySelector('.tf-sheet .tf-btn').click();
  await p.tick();
  assert.match(p.doc.querySelector('.tf-err').textContent, /connection/);
  p.doc.querySelector('.tf-sheet .tf-btn').click();
  await p.tick();
  const ids = p.calls.filter(c => c.key === 'POST /rest/v1/entries').map(c => c.body.id);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert.equal(p.reloaded, 1, 'the duplicate answer counts as saved');
});

test('removed while the page was open: the save explains and Add goes away', async () => {
  let accessCalls = 0;
  const p = await page({ story: STORY(false), session: SESSION, access: null,
    handlers: {
      'POST /rest/v1/rpc/story_access': (b, u, ok) => ok(accessCalls++ === 0 ? { status: 'allowed', trip_id: 'trip-1' } : { status: 'declined' }),
      'POST /rest/v1/entries': (b, u, ok) => ok({ code: '42501', message: 'new row violates row-level security policy' }, 403),
    } });
  await p.tick();
  p.doc.querySelector('.tf-add').click();
  p.doc.querySelector('.tf-sheet textarea').value = 'After removal';
  p.doc.querySelector('.tf-sheet .tf-btn').click();
  await p.tick();
  assert.match(p.doc.querySelector('.tf-err').textContent, /no longer lets you add/);
  assert.equal(p.doc.querySelector('.tf-add'), null);
});

test('the owner signed in on the web is pointed to the app', async () => {
  const p = await page({ story: STORY(true), session: SESSION, access: { status: 'owner', trip_id: 'trip-1' } });
  assert.match(p.text(), /This is your journey/);
  assert.equal(p.doc.querySelector('.tf-add'), null);
});

test('an expired sign-in falls back to the quiet line', async () => {
  const p = await page({ story: STORY(true), session: { access_token: 'old', refresh_token: 'r', expires_at: Date.now() - 1000 },
    handlers: { 'POST /auth/v1/token': (b, u, ok) => ok({ error: 'invalid' }, 400) } });
  assert.match(p.text(), /Were you on this trip\?/);
  assert.equal(p.w.localStorage.getItem('wayfare_web_session_v1'), null);
});
