import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { googleAuthUrl, parseTrip, readGoogleReturn, TRIP_MS, type GoogleTrip } from '../googleWebRules';

const trip: GoogleTrip = { state: 'ab'.repeat(16), rawNonce: 'cd'.repeat(32), at: 1_000_000 };
const now = trip.at + 60_000;
const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln_-A';

test("Google is asked for a signed answer that comes back to ariyoo.app, with only the secret's hash", () => {
  const url = new URL(googleAuthUrl({ clientId: '1-a.apps.googleusercontent.com', returnPage: 'https://ariyoo.app/wayfare/google/', state: trip.state, hashedNonce: 'hash' }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://ariyoo.app/wayfare/google/');
  assert.equal(url.searchParams.get('response_type'), 'id_token');
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
  assert.equal(url.searchParams.get('nonce'), 'hash');
  assert.ok(!url.href.includes(trip.rawNonce));
  assert.ok(!url.href.includes('supabase'));
});

test("only an answer to this phone's own trip is used", () => {
  const link = `wayfare://auth-callback?id_token=${TOKEN}&state=${trip.state}`;
  assert.deepEqual(readGoogleReturn(link, trip, now), { kind: 'token', idToken: TOKEN, rawNonce: trip.rawNonce });
  assert.deepEqual(readGoogleReturn(link, null, now), { kind: 'not-ours' });
  assert.deepEqual(readGoogleReturn(link, { ...trip, state: 'ef'.repeat(16) }, now), { kind: 'not-ours' });
  assert.deepEqual(readGoogleReturn(link, trip, trip.at + TRIP_MS + 1), { kind: 'not-ours' });
  assert.deepEqual(readGoogleReturn(`wayfare://auth-callback?id_token=${TOKEN}`, trip, now), { kind: 'not-ours' });
});

test("Cancel on Google's page is not an error; other refusals are, and the older return link is left alone", () => {
  assert.deepEqual(readGoogleReturn(`wayfare://auth-callback?error=access_denied&state=${trip.state}`, trip, now), { kind: 'cancelled' });
  assert.deepEqual(readGoogleReturn(`wayfare://auth-callback?error=server_error&state=${trip.state}`, trip, now), { kind: 'error', reason: 'server_error' });
  assert.deepEqual(readGoogleReturn('wayfare://auth-callback?code=abc', trip, now), { kind: 'other' });
  assert.deepEqual(readGoogleReturn('wayfare://auth-callback?error=x&error_description=y', trip, now), { kind: 'other' });
});

test('a damaged note of the trip counts as none', () => {
  assert.deepEqual(parseTrip(JSON.stringify(trip)), trip);
  for (const bad of [null, '', '{', '{}', '[]', '{"state":"","rawNonce":"a","at":1}', '{"state":"a","rawNonce":"b"}']) assert.equal(parseTrip(bad), null);
});

/** Runs the website page's own script the way a browser would, and says where it went. */
function handOff(address: string, userAgent: string, kept: string | null = null) {
  const html = readFileSync(path.resolve(__dirname, '../../../../corporate-web/wayfare/google/index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*)<\/script>/)![1];
  const at = new URL(address);
  const nodes: Record<string, { href?: string; textContent?: string; setAttribute: (k: string, v: string) => void }> = {};
  const node = (id: string) => (nodes[id] ??= { setAttribute(_k, v) { this.href = v; } });
  let went: string | null = null;
  let shown = address;
  vm.runInNewContext(script, {
    URLSearchParams, encodeURIComponent,
    location: { hash: at.hash, search: at.search, pathname: at.pathname, replace: (u: string) => { went = u; } },
    history: { replaceState: (_s: unknown, _t: string, u: string) => { shown = u; } },
    navigator: { userAgent },
    localStorage: { getItem: (key: string) => (key === 'wayfare-google-trip' ? kept : null) },
    document: { getElementById: node },
  });
  return { went: went as string | null, shown, button: nodes.open?.href ?? null };
}
const PAGE = 'https://ariyoo.app/wayfare/google/';
const ANDROID = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/140 Mobile';

test("the website page hands Google's answer to the Wayfare app only, and clears it from the address", () => {
  const r = handOff(`${PAGE}#state=${trip.state}&id_token=${TOKEN}&authuser=0&prompt=none`, ANDROID);
  assert.equal(r.went, `intent://auth-callback?id_token=${TOKEN}&state=${trip.state}#Intent;scheme=wayfare;package=app.ariyoo.wayfare;end`);
  assert.equal(r.button, r.went);
  assert.equal(r.shown, '/wayfare/google/');
  const iphone = handOff(`${PAGE}#state=${trip.state}&id_token=${TOKEN}`, 'Mozilla/5.0 (iPhone)');
  assert.deepEqual(readGoogleReturn(iphone.went!, trip, now), { kind: 'token', idToken: TOKEN, rawNonce: trip.rawNonce });
  const refused = handOff(`${PAGE}#error=access_denied&state=${trip.state}`, 'Mozilla/5.0 (iPhone)');
  assert.deepEqual(readGoogleReturn(refused.went!, trip, now), { kind: 'cancelled' });
});

test('a trip that Wayfare in this browser began goes back to it, and nobody else’s does', () => {
  const answer = `${PAGE}#state=${trip.state}&id_token=${TOKEN}`;
  const own = handOff(answer, ANDROID, JSON.stringify(trip));
  assert.equal(own.went, `/wayfare/app/auth-callback/#id_token=${TOKEN}&state=${trip.state}`);
  assert.equal(own.button, own.went);
  assert.equal(own.shown, '/wayfare/google/');
  assert.deepEqual(readGoogleReturn(`https://ariyoo.app${own.went}`, trip, now), { kind: 'token', idToken: TOKEN, rawNonce: trip.rawNonce });
  // Another number, or something unreadable: the answer is the app's, as before.
  for (const kept of [JSON.stringify({ ...trip, state: 'f'.repeat(32) }), '{', '{}', 'null', '"x"']) {
    assert.match(handOff(answer, ANDROID, kept).went!, /^intent:/, kept);
  }
  assert.equal(handOff(`${PAGE}#state=${trip.state}`, ANDROID, JSON.stringify(trip)).went, null);
});

test('the website page opens nothing for an address that is not an answer from Google', () => {
  for (const extra of ['', '#', '#id_token=x', `#state=${trip.state}`, `#state=${trip.state}&id_token=a.b.c;end;S.x=1`, '#state=<b>&error=a%20b']) {
    assert.equal(handOff(PAGE + extra, ANDROID).went, null, extra);
  }
});
