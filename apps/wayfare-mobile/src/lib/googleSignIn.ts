import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { WayfareGoogleCredential } from '../../modules/wayfare-google-credential';
import { googleWebClientId, supabaseAnonKey, supabaseUrl } from '../config';
import { parseAuthRedirect } from './authRedirect';
import { afterSheet, afterSupabase, googleRoute } from './googleNativeRules';
import { authStorage, OAUTH_STORAGE_KEY, oauthClient, supabase } from './supabase';
import { reportError } from './telemetry';
import { EXTRA_LIMIT_MS, withTimeLimit } from './timeLimit';

WebBrowser.maybeCompleteAuthSession();

/** Where Google sends you back (must be in Supabase → Auth → URL Configuration → Redirect URLs). */
export function googleRedirectUrl() {
  return Platform.OS === 'web' ? `${globalThis.location?.origin ?? ''}/auth-callback` : Linking.createURL('auth-callback');
}

/**
 * Whether "Continue with Google" is switched on for this Wayfare server. Offline (or the server not
 * answering) is not "switched off": that throws, so the person is told to check their connection.
 */
export async function googleSignInAvailable(): Promise<boolean> {
  return signInProviderAvailable('google');
}

/** Whether this Wayfare server has a sign-in provider switched on (Google, Apple). Throws offline. */
export async function signInProviderAvailable(provider: 'google' | 'apple'): Promise<boolean> {
  if (!supabaseUrl) return false;
  // A "yes" from the last day is kept, so sign-in doesn't wait on this request every time (and a
  // weak signal doesn't stop it). A "no" is always asked again.
  const key = `wayfare.signInProvider.${provider}`;
  const saved = await AsyncStorage.getItem(key).catch(() => null);
  const savedAt = saved ? Number(saved) : 0;
  if (savedAt && Date.now() - savedAt < 24 * 60 * 60 * 1000) return true;
  let body: { external?: Record<string, boolean | undefined> } | null;
  try {
    const res = await withTimeLimit((input, init) => fetch(input, init), EXTRA_LIMIT_MS)(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } });
    body = await res.json();
  } catch {
    // Offline: an earlier yes (even an older one) still lets sign-in try.
    if (savedAt) return true;
    throw new Error('Network request failed');
  }
  const on = body?.external?.[provider] === true;
  if (on) await AsyncStorage.setItem(key, String(Date.now())).catch(() => undefined);
  else await AsyncStorage.removeItem(key).catch(() => undefined);
  return on;
}

/**
 * On Android the return link reaches the app twice: the browser sheet hands it back, and the app also
 * opens it as the /auth-callback screen. Both finish the same sign-in; the one-time code can only be
 * traded once, so the second caller waits for the first instead of failing with "did not finish".
 */
const finishing = new Map<string, Promise<'signed-in' | 'none'>>();

/** Turns what Google/Supabase put on the return link into a signed-in session. */
export async function finishGoogleSignIn(url: string): Promise<'signed-in' | 'none'> {
  if (!supabase || !oauthClient) return 'none';
  const link = parseAuthRedirect(url);
  if (link.kind === 'error') throw new Error(link.message);
  if (link.kind === 'code') {
    const running = finishing.get(link.code);
    if (running) return running;
    const done = tradeCode(link.code);
    finishing.set(link.code, done);
    return done;
  }
  // Tokens straight on the link are not how this flow works: ignore them rather than trust them.
  return 'none';
}

async function tradeCode(code: string): Promise<'signed-in' | 'none'> {
  if (!supabase || !oauthClient) return 'none';
  // Trade the one-time code (with the secret this app kept) for the session, then sign the main client in.
  const { data, error } = await oauthClient.auth.exchangeCodeForSession(code);
  if (error || !data.session) throw new Error('Google sign-in did not finish. Please try again.');
  const { error: setError } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  // This client only borrowed the session: erase its copy (signing it out would end the shared session).
  await authStorage.removeItem(OAUTH_STORAGE_KEY).catch(() => undefined);
  if (setError) throw setError;
  return 'signed-in';
}

/**
 * Android: Google's own sheet with the accounts already on the phone, no browser. Google's signed
 * token goes to Supabase, which checks it and signs in (the same account as the browser way).
 * 'browser' when this phone or build can't, or the setup isn't finished (reported, then the browser).
 */
async function signInWithGoogleSheet(): Promise<'signed-in' | 'browser'> {
  if (!supabase || !WayfareGoogleCredential || !googleWebClientId) return 'browser';
  const answer = await WayfareGoogleCredential.signIn(googleWebClientId);
  const step = afterSheet(answer);
  // Some older phones' sheet answers "cancelled" even after an account is picked, and that can't be
  // told apart from closing the sheet. So any sheet that ends without signing in goes straight on to
  // Google in the browser: one tap works on every phone (closing the browser too ends it there).
  if (step.kind === 'cancelled') {
    const said = answer.status === 'cancelled' ? answer.message : undefined;
    void reportError(new Error(`cancelled: ${said || '(no message)'}`.slice(0, 300)), 'google-sheet');
    return 'browser';
  }
  if (step.kind === 'browser') {
    if (step.report) void reportError(new Error(step.report), 'google-sheet');
    return 'browser';
  }
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: step.idToken, nonce: step.rawNonce });
  const outcome = afterSupabase(error);
  if (outcome === 'error') throw error;
  if (outcome === 'browser') void reportError(new Error(`supabase ${error?.status}: ${error?.message}`), 'google-sheet');
  return outcome;
}

/**
 * "Continue with Google": on Android, Google's sheet with the phone's accounts; otherwise (or when
 * that can't be used) Google in a browser sheet. Signs in, making the account the first time.
 * Returns 'cancelled' when you close the sheet.
 */
export async function signInWithGoogle(): Promise<'signed-in' | 'cancelled'> {
  if (!supabase || !oauthClient) throw new Error('Cloud sign-in is not configured in this build');
  if (!(await googleSignInAvailable())) throw new Error("Google sign-in isn't available right now. Please try again later, or tap Continue without an account.");
  if (googleRoute({ os: Platform.OS, webClientId: googleWebClientId, hasNativeModule: WayfareGoogleCredential != null }) === 'native') {
    const sheet = await signInWithGoogleSheet();
    if (sheet !== 'browser') return sheet;
  }
  return signInWithGoogleInBrowser();
}

/**
 * Google in a browser sheet, skipping Google's account sheet. The login screen offers it after the
 * account sheet came back without signing in (some older phones answer "cancelled" even after an
 * account is picked), and signInWithGoogle uses it when the account sheet can't be used.
 */
export async function signInWithGoogleInBrowser(): Promise<'signed-in' | 'cancelled'> {
  if (!supabase || !oauthClient) throw new Error('Cloud sign-in is not configured in this build');
  const redirectTo = googleRedirectUrl();
  if (Platform.OS === 'web') {
    const { error } = await oauthClient.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
    return 'cancelled'; // the page leaves for Google and comes back to /auth-callback
  }
  const { data, error } = await oauthClient.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  if (!data?.url) throw new Error('Could not reach Google. Try again.');
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancelled';
  return (await finishGoogleSignIn(result.url)) === 'signed-in' ? 'signed-in' : 'cancelled';
}
