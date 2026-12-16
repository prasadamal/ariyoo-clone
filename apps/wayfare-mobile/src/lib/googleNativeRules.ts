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

/**
 * Google answers "cancelled" both when the person closes the sheet ("activity is cancelled by the
 * user") and for some refusals that are setup problems, which carry a Google status code, e.g.
 * "[16] Account reauth failed" when this copy's signing key isn't registered with Google. Before,
 * those looked like the person changing their mind: the sheet closed and nothing happened.
 */
export function cancelledByPerson(message: string | undefined): boolean {
  const m = (message ?? '').trim();
  if (!m) return true;
  if (/cancel+ed by the user|user cancel+ed|user canceled/i.test(m)) return true;
  return !/\[\d+\]|reauth|developer console|not set up|no credentials|blocked/i.test(m);
}

/**
 * On some phones Google's sheet answers "cancelled by the user" even after the person picked their
 * account (seen Dec 16 on a tester's phone: pick the account, back to the same screen, no error).
 * That reads exactly like closing the sheet, so the first time stays quiet; a second "cancel" within
 * a few minutes means the sheet isn't working for this person, and Google opens in the browser.
 */
export const REPEAT_CANCEL_MS = 3 * 60 * 1000;

export function repeatCancelGoesToBrowser(lastCancelAt: number | undefined, now: number): boolean {
  return lastCancelAt !== undefined && now >= lastCancelAt && now - lastCancelAt <= REPEAT_CANCEL_MS;
}

export function afterSheet(r: NativeGoogleResult): AfterSheet {
  if (r.status === 'cancelled') {
    if (cancelledByPerson(r.message)) return { kind: 'cancelled' };
    return { kind: 'browser', report: `cancelled: ${r.message}`.slice(0, 300) };
  }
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
