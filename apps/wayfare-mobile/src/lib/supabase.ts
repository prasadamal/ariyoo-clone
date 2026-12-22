import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '../config';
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

/** Every request to the server gives up after a minute instead of waiting for ever. */
const requests = { fetch: withTimeLimit((input, init) => fetch(input, init)) };

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { storage: authStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
      global: requests,
    })
  : null;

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
      global: requests,
    })
  : null;
