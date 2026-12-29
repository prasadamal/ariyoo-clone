/**
 * The app's own request code, sign-in client and live location, on a stand-in phone. The test brings
 * the connection, and moves the clock. Nothing here is shared with the modules other tests load.
 */
import Module from 'node:module';
import type { TestContext } from 'node:test';

/** What the phone keeps: its settings and the signed-in account. */
export const stored = new Map<string, string>();
const standIns: Record<string, unknown> = {
  'react-native-url-polyfill/auto': {},
  'react-native': { Platform: { OS: 'android' }, AppState: { addEventListener: () => ({ remove() {} }) } },
  'expo-secure-store': { getItemAsync: async (k: string) => stored.get(k) ?? null, setItemAsync: async (k: string, v: string) => void stored.set(k, v), deleteItemAsync: async (k: string) => void stored.delete(k) },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => stored.get(k) ?? null, setItem: async (k: string, v: string) => void stored.set(k, v), removeItem: async (k: string) => void stored.delete(k) } },
  '../config': { isSupabaseConfigured: true, supabaseUrl: 'https://ref.supabase.co', supabaseAnonKey: 'public-key', getLiveShareBaseUrl: () => 'https://example.org/live/' },
};
const own = ['../phoneClock', '../cloudFetch', '../signOutHere', '../supabase', '../locationState', '../liveShare'].map(m => require.resolve(m));

/** An account as the phone keeps it, with that long left on its token. */
export const account = (expiresInSec: number, access_token = 'h.p.s') =>
  JSON.stringify({ access_token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + expiresInSec, user: { id: 'me' } });

export type Connection = (url: string, init: RequestInit) => Promise<Response>;

/** The app just opened on this phone. `pass` lets time go by quickly. `second` is the app's other line (secondLine.ts). */
export function phone(t: TestContext, connection: Connection, session: string | null, second: Connection = connection) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
  stored.clear();
  if (session) stored.set('sb-ref-auth-token', session);
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    return connection(String(input), init);
  });
  // Only while these load: every other test sees the real modules.
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  const here: Record<string, unknown> = { ...standIns, 'whatwg-fetch': { fetch: async (input: string, init: RequestInit) => second(String(input), init) } };
  loader._load = (request, ...rest) => (request in here ? here[request] : realLoad.call(loader, request, ...rest));
  const forget = () => { for (const m of own) delete require.cache[m]; };
  forget();
  try {
    const live = require('../liveShare') as typeof import('../liveShare');
    const { supabase, signOutThisPhone } = require('../supabase') as typeof import('../supabase');
    const pass = async (ms: number, until: () => boolean = () => false) => {
      for (let at = 0; at < ms && !until(); at += 100) {
        for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
        t.mock.timers.tick(100);
      }
    };
    return { live, supabase: supabase!, signOutThisPhone, pass };
  } finally {
    loader._load = realLoad;
    forget();
  }
}
