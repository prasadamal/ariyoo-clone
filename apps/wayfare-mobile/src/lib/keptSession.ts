/**
 * Staying signed in with no signal. The sign-in token lasts an hour and is renewed online, and the
 * auth client answers "nobody is signed in" while it can't renew it. Opening Wayfare on a mountain
 * the next morning then waited about 25 seconds and showed the sign-in page. The account is still on
 * the phone, so the app opens with that. Pure, tested in __tests__/kept-session.test.ts.
 */
import type { Session, SupabaseClient } from '@supabase/supabase-js';

/** The session as the auth client keeps it on the phone, renewable or not; null when there is none. */
export function parseKeptSession(raw: string | null): Session | null {
  try {
    const s = JSON.parse(raw ?? 'null');
    return s && typeof s.access_token === 'string' && typeof s.refresh_token === 'string' && s.refresh_token && typeof s.user?.id === 'string' ? (s as Session) : null;
  } catch {
    return null;
  }
}

/**
 * The account, for something that needs one. When there is none to use, the error says which it is: no
 * connection (the account is on the phone and its token can't be renewed), or `signInFirst`. Sharing the
 * live location on a mountain said "Sign in to share your live location" to people who were signed in.
 */
export async function sessionOrWhy(auth: Pick<SupabaseClient['auth'], 'getSession'>, kept: () => Promise<Session | null>, signInFirst: string): Promise<Session> {
  const { data } = await auth.getSession();
  if (data.session) return data.session;
  throw new Error((await kept().catch(() => null)) ? 'Network request failed' : signInFirst);
}

type Fetch = typeof fetch;

/**
 * While the token can't be renewed, the client asks for data as "nobody" instead: reads come back
 * empty and changes quietly touch nothing, which looks like the cloud lost the journal. With an
 * account on the phone such a request is treated as what it is, no connection, and tried again later.
 */
export function neverAsNobody(p: { fetch: Fetch; publicKey: string; signedIn: () => Promise<boolean> }): Fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const asNobody = new Headers(init?.headers).get('Authorization') === `Bearer ${p.publicKey}`;
    if (asNobody && !url.includes('/auth/v1/') && (await p.signedIn().catch(() => false))) throw new TypeError('Network request failed');
    return p.fetch(input, init);
  };
}
