import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from 'expo-crypto';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';
import { updateMyProfile } from '../social/profiles';
import { appleDisplayName, appleErrorKind, isNewAccount, needsAppleRevoke, showAppleButton } from './appleSignInRules';
import { signInProviderAvailable } from './googleSignIn';
import { supabase } from './supabase';
import { reportError } from './telemetry';

/** Whether to show "Continue with Apple" (iPhone with Sign in with Apple; never Android or web). */
export async function appleSignInSupported(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  const native = await AppleAuthentication.isAvailableAsync().catch(() => false);
  return showAppleButton(Platform.OS, native);
}

function randomNonce(): string {
  return Array.from(getRandomBytes(32), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * "Continue with Apple": Apple's own sheet (Face ID, "Hide my email" if you like), then Apple's
 * signed token goes to Supabase, which checks it and signs in, making the account the first time.
 * Apple gets a hash of a one-time secret and Supabase the secret itself, so a token can't be replayed.
 */
export async function signInWithApple(): Promise<'signed-in' | 'cancelled'> {
  if (!supabase) throw new Error('Cloud sign-in is not configured in this build');
  if (!(await signInProviderAvailable('apple'))) {
    throw new Error("Apple sign-in isn't available right now. Please try again later, or tap Continue without an account.");
  }
  const rawNonce = randomNonce();
  const hashedNonce = await digestStringAsync(CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (e) {
    if (appleErrorKind(e) === 'cancelled') return 'cancelled';
    throw new Error('Apple sign-in did not finish. Try again.');
  }
  if (!credential.identityToken) throw new Error('Apple sign-in did not finish. Try again.');
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw error;

  // Apple shares the name only the first time. Give it to a brand-new account (the profile was just
  // made from the email address); an existing account keeps its name. Never blocks signing in.
  const name = appleDisplayName(credential.fullName);
  if (name && isNewAccount(data.user?.created_at, Date.now())) {
    await Promise.all([
      supabase.auth.updateUser({ data: { full_name: name } }),
      updateMyProfile({ display_name: name }),
    ]).catch(e => void reportError(e instanceof Error ? e : new Error('apple-name'), 'apple-name'));
  }
  return 'signed-in';
}

/**
 * Before deleting an account that signs in with Apple (iPhone): Apple's sheet gives a fresh
 * one-time code and the apple-revoke function revokes Wayfare's Apple sign-in with it.
 * 'cancelled': the person closed Apple's sheet, so nothing should be deleted yet.
 * 'failed': Apple or the server didn't confirm; the deletion still goes ahead (deleting must
 * always work; the person can also remove Wayfare under their Apple ID's "Sign in with Apple").
 */
export async function revokeAppleBeforeDelete(providers: unknown): Promise<'not-needed' | 'revoked' | 'cancelled' | 'failed'> {
  if (!needsAppleRevoke(Platform.OS, providers) || !supabase) return 'not-needed';
  let code: string | null;
  try {
    code = (await AppleAuthentication.signInAsync({ requestedScopes: [] })).authorizationCode;
  } catch (e) {
    if (appleErrorKind(e) === 'cancelled') return 'cancelled';
    void reportError(new Error('apple-revoke: sheet failed'), 'apple-revoke');
    return 'failed';
  }
  if (!code) return 'failed';
  const { error } = await supabase.functions.invoke('apple-revoke', { body: { authorization_code: code } });
  if (error) {
    void reportError(new Error(`apple-revoke: ${String((error as { message?: string }).message ?? '').slice(0, 80)}`), 'apple-revoke');
    return 'failed';
  }
  return 'revoked';
}
