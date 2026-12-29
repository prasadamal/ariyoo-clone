/** Signing out: this phone only, and also without signal. The app's own sign-in client on a stand-in phone. */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { account, phone, stored } from './standInPhone';

const KEPT = 'sb-ref-auth-token';

function signedIn(t: TestContext, expiresInSec: number, signal: boolean) {
  const net = { signal, asked: [] as string[] };
  const app = phone(t, async url => {
    net.asked.push(url.replace('https://ref.supabase.co/auth/v1', ''));
    if (!net.signal) throw new TypeError('Network request failed');
    if (url.includes('/token')) return Response.json({ ...JSON.parse(account(3600)), access_token: 'new.t.s' });
    return new Response(null, { status: 204 });
  }, account(expiresInSec));
  const told: string[] = [];
  app.supabase.auth.onAuthStateChange(event => { told.push(event); });
  /** Signs out and says how long that took, or why it failed. */
  const out = async () => {
    const tapped = Date.now();
    let ended: { sec: number; failed: string | null } | null = null;
    app.signOutThisPhone().then(() => null, (e: Error) => e.message).then(failed => { ended = { sec: (Date.now() - tapped) / 1000, failed }; });
    await app.pass(90_000, () => ended !== null);
    return ended!;
  };
  return { ...app, net, told, out };
}

test('signing out ends the account on this phone only', async t => {
  const { net, told, out } = signedIn(t, 3000, true);
  const { sec, failed } = await out();
  assert.equal(failed, null);
  assert.ok(sec < 1, `took ${sec} s`);
  assert.deepEqual(net.asked, ['/logout?scope=local']);
  assert.equal(stored.has(KEPT), false);
  assert.ok(told.includes('SIGNED_OUT'));
});

test('without signal: signed out here, and not called a failure', async t => {
  const { told, out } = signedIn(t, 3000, false);
  assert.equal((await out()).failed, null);
  assert.equal(stored.has(KEPT), false);
  assert.ok(told.includes('SIGNED_OUT'));
});

test('without signal and with a token that ran out: signed out within seconds, and the signal coming back signs nobody in', async t => {
  const { net, told, out, pass, supabase } = signedIn(t, -3600, false);
  await pass(60_000); // Wayfare has been open for a minute: the client has given up on a new token for now.
  const { sec, failed } = await out();
  assert.equal(failed, null);
  assert.ok(sec < 7, `took ${sec} s`);
  assert.equal(stored.has(KEPT), false);
  assert.ok(told.includes('SIGNED_OUT'));
  net.signal = true;
  await pass(90_000);
  assert.equal(stored.has(KEPT), false);
  assert.equal((await supabase.auth.getSession()).data.session, null);
  assert.ok(!told.includes('SIGNED_IN') || told.lastIndexOf('SIGNED_IN') < told.indexOf('SIGNED_OUT'));
});

test('a token that ran out, and signed out the moment the app opened: it still ends signed out', async t => {
  const { told, out } = signedIn(t, -3600, false);
  assert.equal((await out()).failed, null);
  assert.equal(stored.has(KEPT), false);
  assert.ok(told.includes('SIGNED_OUT'));
});
