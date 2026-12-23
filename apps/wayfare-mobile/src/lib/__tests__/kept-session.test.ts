import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { neverAsNobody, parseKeptSession } from '../keptSession';

const KEY = 'public-key';
const kept = (expiresInSec: number) => JSON.stringify({ access_token: 'h.p.s', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + expiresInSec, user: { id: 'u1' } });

test('the account kept on the phone counts, also with a token that has run out', () => {
  assert.equal(parseKeptSession(kept(-86_400))?.user.id, 'u1');
  for (const bad of [null, '', '{', 'null', '{}', '{"access_token":"a","user":{"id":"u"}}', '{"access_token":"a","refresh_token":"r"}']) assert.equal(parseKeptSession(bad), null);
});

/** The app's own client over a pretend phone and server. */
function phone(session: string | null) {
  const store = new Map<string, string>(session ? [['k', session]] : []);
  const asked: string[] = [];
  const client = createClient('https://ref.supabase.co', KEY, {
    auth: {
      storageKey: 'k', autoRefreshToken: false, persistSession: true, detectSessionInUrl: false,
      storage: { getItem: async k => store.get(k) ?? null, setItem: async (k, v) => void store.set(k, v), removeItem: async k => void store.delete(k) },
    },
    global: {
      fetch: neverAsNobody({
        publicKey: KEY,
        signedIn: async () => parseKeptSession(store.get('k') ?? null) !== null,
        fetch: (async (input: string, init?: RequestInit) => {
          const auth = new Headers(init?.headers).get('Authorization');
          asked.push(`${new URL(input).pathname} ${auth}`);
          // The connection comes and goes: renewing the token fails, everything else is answered.
          if (input.includes('/token')) return new Response('{"message":"busy"}', { status: 503 });
          return new Response(auth === `Bearer ${KEY}` ? '[]' : '[{"id":"t1"}]', { status: 200, headers: { 'content-type': 'application/json' } });
        }) as typeof fetch,
      }),
    },
  });
  return { client, asked };
}

test('a token that cannot be renewed is no connection, never an empty journal', async t => {
  // The auth client keeps trying for about 25 seconds: let that time pass at once.
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const { client, asked } = phone(kept(-60));
  let done = false;
  const answer = Promise.resolve(client.from('trips').select('id')).finally(() => { done = true; });
  for (let i = 0; i < 5000 && !done; i++) {
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(100);
  }
  const { data, error } = await answer;
  assert.ok(asked.filter(a => a.startsWith('/auth/')).length > 1, 'it tried to renew the token first');
  assert.equal(data, null);
  assert.match(error!.message, /Network request failed/);
  assert.ok(!asked.some(a => a.startsWith('/rest/')), 'the server was not asked as nobody');
});

test('a good token is used, and a phone with no account may still ask as nobody', async () => {
  assert.deepEqual((await phone(kept(3000)).client.from('trips').select('id')).data, [{ id: 't1' }]);
  assert.deepEqual((await phone(null).client.from('trips').select('id')).data, []);
});
