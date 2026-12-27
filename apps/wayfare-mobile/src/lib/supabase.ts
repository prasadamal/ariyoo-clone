import 'react-native-url-polyfill/auto';
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { fetch as fetchOverXhr } from 'whatwg-fetch';
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '../config';
import { straightFromServer, withTokenRenewed } from './cloudFetch';
import { neverAsNobody, parseKeptSession, sessionOrWhy } from './keptSession';
import { withSecondLine } from './secondLine';
import { signOutHere } from './signOutHere';
import { withTimeLimit } from './timeLimit';

export const authStorage = {
  getItem: async (key: string) => {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key);
  },
  setItem: async (key: string, value: string) => {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  removeItem: async (key: string) => {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

/** Expo's `fetch`. On Android also React Native's older one, which has connections of its own, for when Expo's has died. */
const request: typeof fetch = Platform.OS === 'android' ? withSecondLine((input, init) => fetch(input, init), fetchOverXhr) : (input, init) => fetch(input, init);

/** Every request to the server gives up after a minute instead of waiting for ever, and is answered by the server itself. */
const requestInTime = straightFromServer(withTimeLimit(request), Platform.OS === 'web');

/** Where the signed-in session is kept. The name supabase-js picks by itself: changing it signs everyone out. */
const SESSION_STORAGE_KEY = isSupabaseConfigured ? `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token` : '';

/** The account kept on this phone, also when its token has run out and there is no signal to renew it. */
export async function keptSession() {
  return SESSION_STORAGE_KEY ? parseKeptSession(await authStorage.getItem(SESSION_STORAGE_KEY)) : null;
}

/** A token the server takes again: the one another request got meanwhile, or a new one. */
async function renewedToken(refused: string) {
  const { data } = await supabase!.auth.getSession();
  if (data.session && data.session.access_token !== refused) return data.session.access_token;
  const { data: renewed, error } = await supabase!.auth.refreshSession();
  if (error && isAuthRetryableFetchError(error)) throw new TypeError('Network request failed');
  return renewed.session?.access_token ?? null;
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { storage: authStorage, storageKey: SESSION_STORAGE_KEY, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
      global: {
        fetch: withTokenRenewed({
          fetch: neverAsNobody({ fetch: requestInTime, publicKey: supabaseAnonKey, signedIn: async () => (await keptSession()) !== null }),
          renew: renewedToken,
        }),
      },
    })
  : null;

/** Signs this phone out, also without signal. The person's other phones stay signed in. */
export async function signOutThisPhone() {
  if (supabase) await signOutHere(supabase.auth, () => authStorage.removeItem(SESSION_STORAGE_KEY));
}

/** The signed-in account, or an error a person can act on: no connection, or `signInFirst`. */
export async function signedInSession(signInFirst: string) {
  if (!supabase) throw new Error(signInFirst);
  return sessionOrWhy(supabase.auth, keptSession, signInFirst);
}

/**
 * A second client used only for "Continue with Google". It uses the code-exchange flow (PKCE): the
 * return link carries a one-time code that is worthless without a secret kept inside the app, so
 * another app that registered the same wayfare:// link can't use it to sign in as you. The signed-in
 * session is then handed to the main client above and this client's own copy is erased.
 */
export const OAUTH_STORAGE_KEY = 'wayfare-oauth';

export const oauthClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { storage: authStorage, storageKey: OAUTH_STORAGE_KEY, flowType: 'pkce', autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
      global: { fetch: requestInTime },
    })
  : null;
