/**
 * A phone whose clock is wrong, or is set back by hand on arrival in another country. The app's own request
 * code, sign-in client and live location, with a stand-in for Android's network code and for the server,
 * which has a clock of its own.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { straightFromServer } from '../cloudFetch';
import { msSince } from '../phoneClock';
import { userMessage } from '../userMessage';
import { account, phone, stored, type Connection } from './standInPhone';

const HOUR = 3600_000;
const HERE = { latitude: 9.93, longitude: 76.26, accuracy: 5 };
type Link = { id: string; expires_at: string; made: number; latitude: number };

/** The server: a token is good for an hour, and a live link for 72 hours at most (as in its table). */
function server(clock: () => number) {
  const tokens = new Map([['kept', clock()]]);
  const s = {
    entries: [{ id: 'first' }],
    link: null as Link | null,
    renewals: 0,
    renew: null as (() => Response) | null,
    connection: (async (url, init) => {
      const { pathname, searchParams } = new URL(url);
      const say = (body: unknown, status = 200) => Response.json(body, { status, headers: { date: new Date(clock()).toUTCString() } });
      const body = JSON.parse(String(init.body ?? '{}'));
      if (pathname === '/auth/v1/token') {
        s.renewals++;
        if (s.renew) return s.renew();
        const access_token = `token-${s.renewals}`;
        tokens.set(access_token, clock());
        return say({ access_token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(clock() / 1000) + 3600, user: { id: 'me' } });
      }
      const given = tokens.get(new Headers(init.headers).get('Authorization')!.replace('Bearer ', ''));
      if (given === undefined || clock() - given > HOUR) return say({ code: 'PGRST303', message: 'JWT expired' }, 401);
      if (pathname === '/rest/v1/entries') return say(s.entries);
      assert.equal(pathname, '/rest/v1/live_shares');
      if (init.method === 'POST') {
        // check (expires_at <= created_at + interval '72 hours')
        if (Date.parse(body.expires_at) > clock() + 72 * HOUR) return say({ code: '23514', message: 'new row for relation "live_shares" violates check constraint' }, 400);
        s.link = { id: 'link', expires_at: body.expires_at, made: clock(), latitude: body.latitude };
        return say(s.link);
      }
      if (init.method === 'PATCH' && s.link) {
        assert.equal(searchParams.get('id'), 'eq.link');
        Object.assign(s.link, body);
      }
      return say(s.link ? [s.link] : []);
    }) as Connection,
  };
  return s;
}

/** Android keeps every answer, and takes a kept one for new while the phone's clock is before its date. */
function androidKeeps(connection: Connection): Connection {
  const kept = new Map<string, { body: string; date: string }>();
  return async (url, init) => {
    const keep = (init.method ?? 'GET') === 'GET' && new Headers(init.headers).get('Cache-Control') !== 'no-store';
    const copy = kept.get(url);
    if (keep && copy && Date.now() < Date.parse(copy.date)) return new Response(copy.body, { headers: { 'content-type': 'application/json', date: copy.date } });
    const answer = await connection(url, init);
    if (keep) kept.set(url, { body: await answer.clone().text(), date: answer.headers.get('date')! });
    return answer;
  };
}

/** A phone that is `off` ms ahead of the server (behind when negative), just opened with a token given now. */
function wrongClock(t: TestContext, off: number) {
  const start = Date.now();
  let moved = 0; // by hand, after the start
  const cloud = server(() => Date.now() - moved);
  const app = phone(t, androidKeeps((url, init) => cloud.connection(url, init)), account(3600, 'kept'));
  const setClock = (by: number) => { moved += by; t.mock.timers.setTime(Date.now() + by); };
  assert.ok(Date.now() - start < 1000);
  if (off) setClock(off);
  const run = async <T>(work: PromiseLike<T>, ms = 60_000): Promise<T> => {
    let done = false;
    const result = Promise.resolve(work).finally(() => { done = true; });
    result.catch(() => undefined);
    await app.pass(ms, () => done);
    return result;
  };
  const list = async () => {
    const { data, error } = await run(app.supabase.from('entries').select('id'));
    return error ? error.message : (data as { id: string }[]).map(r => r.id).join(' ');
  };
  return { ...app, cloud, setClock, run, list, serverTime: () => Date.now() - moved };
}

test('after the clock was set back the app still gets the list as it is, not the copy on the phone', async t => {
  const { list, setClock, cloud } = wrongClock(t, 0);
  assert.equal(await list(), 'first');
  setClock(-5 * HOUR);
  cloud.entries.push({ id: 'written-now' });
  assert.equal(await list(), 'first written-now');
});

test('the stand-in does what Android does: without the app asking for a new answer, it gives the old one', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let answers = 0;
  const date = new Date().toUTCString();
  const ask = androidKeeps(async () => Response.json(++answers, { headers: { date } }));
  const read = async (how: typeof ask) => (await how('https://ref.supabase.co/rest/v1/entries', {})).json();
  assert.equal(await read(ask), 1);
  t.mock.timers.setTime(Date.now() - 5 * HOUR);
  assert.equal(await read(ask), 1, 'the old copy');
  assert.equal(await read(straightFromServer(ask as typeof fetch) as Connection), 2);
});

test('only reading asks for that; a browser gets its own setting, and an upload keeps its header', async () => {
  const seen: RequestInit[] = [];
  const request = (async (_url: string, init: RequestInit) => { seen.push(init); return Response.json([]); }) as typeof fetch;
  const headers = { apikey: 'k', 'cache-control': '3600' };
  await straightFromServer(request)('https://x', { headers });
  await straightFromServer(request)('https://x', { method: 'POST', headers });
  await straightFromServer(request, true)('https://x', { method: 'HEAD', headers });
  assert.deepEqual(seen.map(i => [new Headers(i.headers).get('cache-control'), new Headers(i.headers).get('apikey'), i.cache]), [
    ['no-store', 'k', undefined],
    ['3600', 'k', undefined],
    ['3600', 'k', 'no-store'],
  ]);
});

test('hours behind: a token the server has closed is renewed once, for everything that was asked with it', async t => {
  const { supabase, cloud, run, list, pass } = wrongClock(t, -5 * HOUR);
  assert.equal(await list(), 'first');
  await pass(HOUR + 60_000);
  const all = await run(Promise.all([1, 2, 3].map(() => supabase.from('entries').select('id'))));
  assert.deepEqual(all.map(a => a.data ?? a.error), [1, 2, 3].map(() => [{ id: 'first' }]));
  assert.equal(cloud.renewals, 1);
  // From then on the phone counts the hour by its own clock, and renews in time by itself.
  await pass(HOUR + 60_000);
  assert.equal(await list(), 'first');
  assert.equal(cloud.renewals, 2);
});

test('hours ahead: one new token, not one before every request', async t => {
  const { cloud, list } = wrongClock(t, 5 * HOUR);
  for (let i = 0; i < 10; i++) assert.equal(await list(), 'first');
  assert.equal(cloud.renewals, 1);
});

test('a token that cannot be renewed: no connection and a closed account are told apart', async t => {
  const { cloud, list, pass } = wrongClock(t, -5 * HOUR);
  await pass(HOUR + 60_000);
  cloud.renew = () => { throw new TypeError('Network request failed'); };
  assert.match(userMessage(await list(), 'x'), /Check your internet connection/);
  await pass(2 * 60_000); // the sign-in client asks again after a minute
  cloud.renew = () => Response.json({ error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, { status: 400 });
  assert.match(userMessage(await list(), 'x'), /You were signed out/);
});

for (const [name, off] of [['right', 0], ['two seconds ahead', 2000], ['five hours ahead', 5 * HOUR], ['five hours behind', -5 * HOUR]] as const) {
  test(`a live link lasts as long as it says: clock ${name}`, async t => {
    const { live, run, cloud, serverTime } = wrongClock(t, off);
    for (const hours of [4, 72]) {
      const state = await run(live.createLiveShare({ hours, label: null, ...HERE }));
      const lasts = Date.parse(cloud.link!.expires_at) - cloud.link!.made;
      assert.ok(lasts > hours * HOUR - 5000 && lasts <= hours * HOUR, `${lasts / HOUR} h instead of ${hours}`);
      // The phone's own timers and "Sharing until" go by the phone's clock.
      assert.ok(Math.abs(Date.parse(state.expiresAt) - Date.now() - hours * HOUR) < 5000);
      assert.ok(serverTime() - cloud.link!.made < 5000);
      await run(live.endLiveShare()); // one link at a time
    }
  });
}

test('the clock set back while the location is shared: positions still go out, and it ends when the link does', async t => {
  const { live, run, cloud, setClock, pass } = wrongClock(t, 0);
  await run(live.createLiveShare({ hours: 4, label: null, ...HERE }));
  setClock(-5 * HOUR);
  await run(live.pushLiveLocation({ ...HERE, latitude: 10.5 }));
  assert.equal(cloud.link!.latitude, 10.5);
  assert.ok(stored.has('wayfare_live_share_v1'));
  t.mock.timers.setTime(Date.now() + 4 * HOUR); // the four hours are over, but by the phone's clock it still lasts five
  await run(live.pushLiveLocation({ ...HERE, latitude: 11 }));
  assert.ok(!stored.has('wayfare_live_share_v1'), 'the phone knows that it is over');
});

test('"how long ago" after the clock went back: long ago, never "in a few hours"', () => {
  assert.equal(msSince(1000, 61_000), 60_000);
  assert.equal(msSince(1000, 1000), 0);
  assert.equal(msSince(5 * HOUR, 0), Infinity);
});
