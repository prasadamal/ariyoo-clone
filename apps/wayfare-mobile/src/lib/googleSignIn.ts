import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { supabaseAnonKey, supabaseUrl } from '../config';
import { parseAuthRedirect } from './authRedirect';
import { supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

/** Where Google sends you back (must be in Supabase → Auth → URL Configuration → Redirect URLs). */
export function googleRedirectUrl() {
  return Platform.OS === 'web' ? `${globalThis.location?.origin ?? ''}/auth-callback` : Linking.createURL('auth-callback');
}

/** Whether "Continue with Google" is switched on for this Wayfare server. */
export async function googleSignInAvailable(): Promise<boolean> {
  if (!supabaseUrl) return false;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } });
    const body = await res.json();
    return body?.external?.google === true;
  } catch {
    return false;
  }
}

/** Turns what Google/Supabase put on the return link into a signed-in session. */
export async function finishGoogleSignIn(url: string): Promise<'signed-in' | 'none'> {
  if (!supabase) return 'none';
  const link = parseAuthRedirect(url);
  if (link.kind === 'error') throw new Error(link.message);
  if (link.kind === 'tokens') {
    const { error } = await supabase.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
    if (error) throw error;
    return 'signed-in';
  }
  if (link.kind === 'code') {
    const { error } = await supabase.auth.exchangeCodeForSession(link.code);
    if (error) throw error;
    return 'signed-in';
  }
  return 'none';
}

/**
 * "Continue with Google": opens Google in a browser sheet and signs in (making the account the first
 * time). Returns 'cancelled' when you close the sheet.
 */
export async function signInWithGoogle(): Promise<'signed-in' | 'cancelled'> {
  if (!supabase) throw new Error('Cloud sign-in is not configured in this build');
  if (!(await googleSignInAvailable())) throw new Error("Google sign-in isn't switched on yet. Use your email for now.");
  const redirectTo = googleRedirectUrl();
  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
    return 'cancelled'; // the page leaves for Google and comes back to /auth-callback
  }
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  if (!data?.url) throw new Error('Could not reach Google. Try again.');
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancelled';
  return (await finishGoogleSignIn(result.url)) === 'signed-in' ? 'signed-in' : 'cancelled';
}
