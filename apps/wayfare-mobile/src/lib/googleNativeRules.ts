/**
 * "Continue with Google" on Android: Google's own sheet first (no browser), the browser as the
 * fallback. Pure rules, tested in __tests__/google-native.test.ts; googleSignIn.ts does the calls.
 */
import type { NativeGoogleResult } from '../../modules/wayfare-google-credential';

/** A Google OAuth "Web application" client ID, the one Supabase's Google provider uses. */
const WEB_CLIENT_ID = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

export function isWebClientId(value: string | undefined): value is string {
  return !!value && WEB_CLIENT_ID.test(value);
}

/** Google's sheet needs Android, this build's native module, and the web client ID in the build. */
export function googleRoute(i: { os: string; webClientId: string | undefined; hasNativeModule: boolean }): 'native' | 'browser' {
  return i.os === 'android' && i.hasNativeModule && isWebClientId(i.webClientId) ? 'native' : 'browser';
}

export type AfterSheet =
  | { kind: 'token'; idToken: string; rawNonce: string }
  | { kind: 'cancelled' }
  /** Open Google in the browser instead; `report` says why, for the error log (a setup problem). */
  | { kind: 'browser'; report?: string };

export function afterSheet(r: NativeGoogleResult): AfterSheet {
  if (r.status === 'cancelled') return { kind: 'cancelled' };
  if (r.status === 'signed-in') {
    return r.idToken && r.rawNonce ? { kind: 'token', idToken: r.idToken, rawNonce: r.rawNonce } : { kind: 'browser', report: 'empty-token' };
  }
  // Wayfare went to the background while the sheet was coming up: nothing to fix, just try the browser.
  if (r.code === 'no-activity') return { kind: 'browser' };
  return { kind: 'browser', report: `${r.code}: ${r.message}`.slice(0, 300) };
}

/**
 * Supabase's answer to Google's token. A refusal (4xx: the token's audience or nonce isn't what
 * the server expects, a setup problem) falls back to the browser so the person still gets in; no
 * answer at all (offline, server down) is shown as an error, as the browser would fail too.
 */
export function afterSupabase(error: { status?: number } | null): 'signed-in' | 'browser' | 'error' {
  if (!error) return 'signed-in';
  return typeof error.status === 'number' && error.status >= 400 && error.status < 500 ? 'browser' : 'error';
}
