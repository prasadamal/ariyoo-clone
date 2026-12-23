/**
 * "Continue with Google" in the browser, through ariyoo.app. Google names the site it sends people
 * back to: through Supabase that was a long project address nobody knows, so sign-in looked like a
 * scam. Now Google sends them to ariyoo.app/wayfare/google/, and that page hands Google's signed
 * answer to the app. Pure rules, tested in __tests__/google-web.test.ts; googleSignIn.ts does the calls.
 */
import { linkParams } from './authRedirect';

/** One browser trip to Google. Only this phone knows it, so an answer to anyone else's trip is ignored. */
export type GoogleTrip = { state: string; rawNonce: string; at: number };

/** Longer than anyone needs to pick an account and type a password. */
export const TRIP_MS = 30 * 60 * 1000;

export function parseTrip(raw: string | null): GoogleTrip | null {
  try {
    const t = JSON.parse(raw ?? 'null');
    return t && typeof t.state === 'string' && t.state && typeof t.rawNonce === 'string' && t.rawNonce && typeof t.at === 'number' ? t : null;
  } catch {
    return null;
  }
}

/**
 * Google's own sign-in page. It answers with an ID token that carries the hash of this trip's
 * secret; Supabase only accepts it together with the secret itself, which never leaves the app
 * before that. So a token that ended up anywhere else can't be used to sign in.
 */
export function googleAuthUrl(p: { clientId: string; returnPage: string; state: string; hashedNonce: string }): string {
  const q = {
    client_id: p.clientId,
    redirect_uri: p.returnPage,
    response_type: 'id_token',
    scope: 'openid email profile',
    prompt: 'select_account',
    state: p.state,
    nonce: p.hashedNonce,
  };
  return `https://accounts.google.com/o/oauth2/v2/auth?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

export type GoogleReturn =
  | { kind: 'token'; idToken: string; rawNonce: string }
  /** "Cancel" on Google's page. */
  | { kind: 'cancelled' }
  | { kind: 'error'; reason: string }
  /** Google's answer, but not to the trip this phone is on (an old link, or someone else's). */
  | { kind: 'not-ours' }
  /** Some other link: not from this page at all. */
  | { kind: 'other' };

/** Reads wayfare://auth-callback?id_token=…&state=… (or ?error=…&state=…). */
export function readGoogleReturn(url: string, trip: GoogleTrip | null, now: number): GoogleReturn {
  const p = linkParams(url);
  const state = p.get('state');
  const idToken = p.get('id_token');
  const error = p.get('error');
  // Supabase's own return link (the older way) carries a code, or an error with no state.
  if (!idToken && !(error && state)) return { kind: 'other' };
  if (!trip || !state || state !== trip.state || now - trip.at > TRIP_MS || now < trip.at - TRIP_MS) return { kind: 'not-ours' };
  if (idToken) return { kind: 'token', idToken, rawNonce: trip.rawNonce };
  return error === 'access_denied' ? { kind: 'cancelled' } : { kind: 'error', reason: String(error).slice(0, 80) };
}
