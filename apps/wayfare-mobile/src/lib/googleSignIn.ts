import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { supabaseAnonKey, supabaseUrl } from '../config';
import { parseAuthRedirect } from './authRedirect';
import { authStorage, OAUTH_STORAGE_KEY, oauthClient, supabase } from './supabase';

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
  if (!supabaseUrl) return false;
  let body: { external?: { google?: boolean } } | null;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } });
    body = await res.json();
  } catch {
    throw new Error('Network request failed');
  }
  return body?.external?.google === true;
}

/** Turns what Google/Supabase put on the return link into a signed-in session. */
export async function finishGoogleSignIn(url: string): Promise<'signed-in' | 'none'> {
  if (!supabase || !oauthClient) return 'none';
  const link = parseAuthRedirect(url);
  if (link.kind === 'error') throw new Error(link.message);
  if (link.kind === 'code') {
    // Trade the one-time code (with the secret this app kept) for the session, then sign the main client in.
    const { data, error } = await oauthClient.auth.exchangeCodeForSession(link.code);
    if (error || !data.session) throw new Error('Google sign-in did not finish. Please try again.');
    const { error: setError } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
    // This client only borrowed the session: erase its copy (signing it out would end the shared session).
    await authStorage.removeItem(OAUTH_STORAGE_KEY).catch(() => undefined);
    if (setError) throw setError;
    return 'signed-in';
  }
  // Tokens straight on the link are not how this flow works: ignore them rather than trust them.
  return 'none';
}

/**
 * "Continue with Google": opens Google in a browser sheet and signs in (making the account the first
 * time). Returns 'cancelled' when you close the sheet.
 */
export async function signInWithGoogle(): Promise<'signed-in' | 'cancelled'> {
  if (!supabase || !oauthClient) throw new Error('Cloud sign-in is not configured in this build');
  if (!(await googleSignInAvailable())) throw new Error("Google sign-in isn't available right now. Please try again later, or tap Just journal for now.");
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
