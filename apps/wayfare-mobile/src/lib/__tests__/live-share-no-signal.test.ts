/**
 * Live location on a mountain: no signal, and the sign-in on the phone ran out an hour ago. The app's own
 * code and its own sign-in client, with a stand-in phone and network.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test, type TestContext } from 'node:test';

const stored = new Map<string, string>();
const standIns: Record<string, unknown> = {
  'react-native-url-polyfill/auto': {},
  'react-native': { Platform: { OS: 'android' }, AppState: { addEventListener: () => ({ remove() {} }) } },
  'expo-secure-store': { getItemAsync: async (k: string) => stored.get(k) ?? null, setItemAsync: async (k: string, v: string) => void stored.set(k, v), deleteItemAsync: async (k: string) => void stored.delete(k) },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => stored.get(k) ?? null, setItem: async (k: string, v: string) => void stored.set(k, v), removeItem: async (k: string) => void stored.delete(k) } },
  '../config': { isSupabaseConfigured: true, supabaseUrl: 'https://ref.supabase.co', supabaseAnonKey: 'public-key', getLiveShareBaseUrl: () => 'https://example.org/live/' },
};
const own = ['../supabase', '../locationState', '../liveShare'].map(m => require.resolve(m));

const HERE = { latitude: 9.93, longitude: 76.26, accuracy: 5 };
const account = (expiresInSec: number) => JSON.stringify({ access_token: 'h.p.s', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + expiresInSec, user: { id: 'me' } });

/** The app just opened on this phone. `sent` is what reached the server, `pass` lets time go by quickly. */
function phone(t: TestContext, session: string | null) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
  stored.clear();
  if (session) stored.set('sb-ref-auth-token', session);
  const net = { signal: false, sent: [] as { method: string; body: Record<string, unknown> }[] };
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    if (!net.signal) throw new TypeError('Network request failed');
    const body = JSON.parse(String(init.body ?? '{}'));
    if (String(input).includes('/token')) return Response.json({ ...JSON.parse(account(3600)), access_token: 'new.t.s' });
    net.sent.push({ method: init.method ?? 'GET', body });
    return Response.json([{ id: 'link', expires_at: body.expires_at }]);
  });
  // Only while these load: every other test sees the real modules.
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  for (const m of own) delete require.cache[m];
  let app: typeof import('../liveShare');
  try { app = require('../liveShare'); } finally { loader._load = realLoad; for (const m of own) delete require.cache[m]; }
  const pass = async (ms: number, until: () => boolean = () => false) => {
    for (let at = 0; at < ms && !until(); at += 100) {
      for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(100);
    }
  };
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
