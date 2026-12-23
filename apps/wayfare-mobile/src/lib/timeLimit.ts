/**
 * Time limits. On Android the app's web requests have none of their own, so on a connection that
 * died without saying so (a tunnel, a lift, a hill road) a request waited for ever: the backup never
 * finished, and signing out, removing journals and route points waited behind it until the app was
 * closed. Pure, so it can be tested without a phone.
 */

/** Long enough for a full page of moments on a very slow connection. */
export const REQUEST_LIMIT_MS = 60_000;

/** For small extras (weather, exchange rates): better without than waiting. */
export const EXTRA_LIMIT_MS = 12_000;

type Fetch = typeof globalThis.fetch;

/** The same request function, but it gives up after `limitMs`, also when the answer stops halfway. */
export function withTimeLimit(request: Fetch, limitMs = REQUEST_LIMIT_MS): Fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const outer = init?.signal;
    if (outer?.aborted) controller.abort();
    else outer?.addEventListener('abort', () => controller.abort(), { once: true });
    let late = false;
    // Kept running after the answer starts, because its body can stall too. Once everything has
    // arrived, stopping it does nothing.
    const timer = setTimeout(() => {
      late = true;
      controller.abort();
    }, limitMs);
    (timer as unknown as { unref?: () => void }).unref?.();
    try {
      return await request(input, { ...init, signal: controller.signal });
    } catch (e) {
      clearTimeout(timer);
      if (!late) throw e;
      // This name tells the Supabase client not to try the same request three more times.
      const error = new Error('request timeout');
      error.name = 'AbortError';
      throw error;
    }
  };
}

/** What `work` gives, or null if it takes longer than `ms`. A failure is passed on as it is. */
export function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
