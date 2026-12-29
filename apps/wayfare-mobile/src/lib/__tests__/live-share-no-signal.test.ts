/**
 * Live location on a mountain: no signal, and the sign-in on the phone ran out an hour ago. The app's own
 * code and its own sign-in client, with a stand-in phone and network.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { account, phone as openApp, stored } from './standInPhone';

const HERE = { latitude: 9.93, longitude: 76.26, accuracy: 5 };

/** The app just opened on this phone. `sent` is what reached the server. */
function phone(t: TestContext, session: string | null) {
  const net = { signal: false, sent: [] as { method: string; body: Record<string, unknown> }[] };
  const { live: app, pass } = openApp(t, async (url, init) => {
    if (!net.signal) throw new TypeError('Network request failed');
    const body = JSON.parse(String(init.body ?? '{}'));
    if (url.includes('/token')) return Response.json({ ...JSON.parse(account(3600)), access_token: 'new.t.s' });
    net.sent.push({ method: init.method ?? 'GET', body });
    return Response.json([{ id: 'link', expires_at: body.expires_at }]);
  }, session);
  return { app, net, pass };
}

test('"Stop sharing" stops at once, also while a position is looking for signal, and that position is never sent', async t => {
  const { app, net, pass } = phone(t, account(-3600));
  stored.set('wayfare_live_share_v1', JSON.stringify({ id: 'link', label: null, expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString() }));
  void app.pushLiveLocation(HERE);
  await pass(1000);
  const tapped = Date.now();
  let stopped = 0;
  let result = '';
  void app.stopLiveShareHere(async () => { stopped = Date.now(); }).then(r => { result = r; });
  await pass(60_000, () => result !== '');
  assert.ok(stopped - tapped < 1000, `the phone stopped ${stopped ? (stopped - tapped) / 1000 : 'not at all, 60'} s after the tap`);
  assert.equal(result, 'pending');
  // Back in signal: the link ends by itself, and no position goes out.
  net.signal = true;
  await pass(120_000, () => net.sent.length > 0);
  await pass(30_000);
  assert.ok(net.sent.length > 0, 'the link is ended');
  for (const s of net.sent) assert.deepEqual(s.body, { expires_at: 'now' });
});

test('without signal, starting to share says so; "Sign in" is only for a phone without an account', async t => {
  const start = async (session: string | null) => {
    const { app, pass } = phone(t, session);
    let failed: Error | null = null;
    void app.createLiveShare({ hours: 8, label: null, ...HERE }).catch((e: Error) => { failed = e; });
    await pass(90_000, () => failed !== null);
    t.mock.timers.reset();
    t.mock.restoreAll();
    return failed!.message;
  };
  assert.equal(await start(account(-3600)), 'Network request failed');
  assert.equal(await start(null), 'Sign in to share your live location');
});

test('a connection that never answers: starting to share says so after 20 seconds', async t => {
  const { live, pass } = openApp(t, () => new Promise(() => undefined), account(3000));
  const tapped = Date.now();
  let failed: Error | null = null;
  void live.createLiveShare({ hours: 8, label: null, ...HERE }).catch((e: Error) => { failed = e; });
  await pass(90_000, () => failed !== null);
  assert.match(failed!.message, /Check your internet connection/);
  assert.ok(Date.now() - tapped < 21_000, `after ${(Date.now() - tapped) / 1000} s`);
});

test('a position is sent once the sign-in can be renewed, and a minute has to pass before the next', async t => {
  const { app, net, pass } = phone(t, account(-3600));
  stored.set('wayfare_live_share_v1', JSON.stringify({ id: 'link', label: null, expiresAt: new Date(Date.now() + 8 * 3600_000).toISOString() }));
  net.signal = true;
  let done = 0;
  const push = () => void app.pushLiveLocation(HERE).then(() => { done++; });
  push();
  await pass(5000, () => done === 1);
  push();
  await pass(5000, () => done === 2);
  assert.deepEqual(net.sent.map(s => s.body), [{ latitude: 9.93, longitude: 76.26, accuracy_m: 5 }]);
  await pass(61_000);
  push();
  await pass(5000, () => done === 3);
  assert.equal(net.sent.length, 2);
});

/** A server that makes links ("link-1", "link-2") and ends them, on a connection the test can break. */
function server(t: TestContext) {
  const net = { ending: 'works' as 'works' | 'fails' | 'hangs', made: 0, ended: [] as string[] };
  const { live: app, pass } = openApp(t, async (url, init) => {
    if (init.method === 'PATCH') {
      if (net.ending === 'hangs') return new Promise(() => undefined);
      if (net.ending === 'fails') throw new TypeError('Network request failed');
      net.ended.push(new URL(url).searchParams.get('id')!.replace('eq.', ''));
      return Response.json({ id: 'x' });
    }
    if (init.method === 'POST') net.made += 1;
    return Response.json(init.method === 'POST' ? { id: `link-${net.made}` } : []);
  }, account(80_000));
  /** Waits for the work while time goes by. */
  const soon = async <T>(work: Promise<T>) => {
    let done = false;
    void work.then(() => { done = true; }, () => { done = true; });
    await pass(60_000, () => done);
    return work;
  };
  return { app, net, pass, soon };
}
const nothing = async () => undefined;

test('two links stopped one after the other without an answer: both end once there is signal', async t => {
  const { app, net, pass, soon } = server(t);
  for (const link of ['link-1', 'link-2']) {
    assert.equal((await soon(app.createLiveShare({ hours: 8, label: null, ...HERE }))).id, link);
    net.ending = 'fails';
    assert.equal(await soon(app.stopLiveShareHere(nothing)), 'pending');
  }
  await pass(20_000);
  assert.deepEqual(net.ended, []);
  net.ending = 'works';
  await pass(60_000, () => net.ended.length === 2);
  assert.deepEqual(net.ended, ['link-1', 'link-2']);
  await pass(60_000);
  assert.equal(net.ended.length, 2, 'and then it stops asking');
});

test('a double tap on "Share live" makes one link', async t => {
  const { app, net, soon } = server(t);
  const start = () => app.createLiveShare({ hours: 8, label: null, ...HERE });
  const [first, second] = await soon(Promise.all([start(), start()]));
  assert.deepEqual([first.id, second.id, net.made], ['link-1', 'link-1', 1]);
});

test('"Stop sharing" does not wait for an older link that is still looking for signal', async t => {
  const { app, net, pass, soon } = server(t);
  net.ending = 'hangs';
  await soon(app.createLiveShare({ hours: 8, label: null, ...HERE }));
  await soon(app.stopLiveShareHere(nothing));
  await soon(app.createLiveShare({ hours: 8, label: null, ...HERE }));
  await pass(16_000); // the next round for the first link is under way
  const tapped = Date.now();
  let stopped = 0;
  void app.stopLiveShareHere(async () => { stopped = Date.now(); });
  await pass(60_000, () => stopped > 0);
  assert.ok(stopped - tapped < 1000, `the phone stopped ${(stopped - tapped) / 1000} s after the tap`);
});

test('back in signal, but the open connection has died without a word: the stopped link ends within a minute', async t => {
  const ended: string[] = [];
  const answer = async (url: string, init: RequestInit) => {
    if (init.method === 'PATCH') ended.push(new URL(url).searchParams.get('id')!);
    return Response.json(init.method === 'GET' ? [] : { id: 'link-1', expires_at: new Date(Date.now() + 8 * 3600_000).toISOString() });
  };
  let dead = false;
  const { live, pass } = openApp(t, async (url, init) => {
    if (!dead) return answer(url, init);
    return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('given up'))));
  }, account(80_000), answer);
  let on = false;
  void live.createLiveShare({ hours: 8, label: null, ...HERE }).then(() => { on = true; });
  await pass(5000, () => on);
  dead = true;
  let said = '';
  const tapped = Date.now();
  void live.stopLiveShareHere(nothing).then(r => { said = r; });
  await pass(10_000, () => said !== '');
  assert.equal(said, 'pending');
  await pass(5 * 60_000, () => ended.length > 0);
  assert.deepEqual(ended, ['eq.link-1']);
  assert.ok(Date.now() - tapped < 60_000, `after ${(Date.now() - tapped) / 1000} s`);
});
