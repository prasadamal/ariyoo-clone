import type { SupabaseClient } from '@supabase/supabase-js';

/** How long signing out waits for the server before the phone forgets the account by itself. */
const SERVER_GETS_MS = 5_000;

/**
 * Signs this phone out, with or without signal, and only this phone: signing out on an old phone used to
 * end the account on every phone the person has.
 *
 * Without signal the auth client either signs out here and still reports the request that failed, or, once
 * its token has run out, tries to renew it for half a minute and then stays signed in. The person asked to
 * be signed out, so the phone forgets the account either way. `forget` removes the kept session; the
 * client then finds none and tells the screens "signed out" without asking the server.
 */
export async function signOutHere(auth: Pick<SupabaseClient['auth'], 'signOut'>, forget: () => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([
    auth.signOut({ scope: 'local' }).then(({ error }) => !error, () => false),
    new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), SERVER_GETS_MS); }),
  ]);
  clearTimeout(timer);
  if (done) return;
  await forget();
  const { error } = await auth.signOut({ scope: 'local' });
  if (error) throw error;
}
