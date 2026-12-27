/**
 * A second line to the server. Android sends all of the app's requests over one open connection. When that
 * dies without saying so (a tunnel, a hill road, a network that forgot it), the time limit (timeLimit.ts)
 * ends the request, but not the connection: every retry went into the same dead one and, by using it, kept
 * the phone from closing it. A stopped live link went on showing its last place, and the backup waited,
 * until the app was closed. Now the next requests go over a line of their own until the first is as good
 * as new. Pure, tested in __tests__/second-line.test.ts.
 */

type Fetch = typeof globalThis.fetch;

/** No answer has begun after this long: the connection may be dead. */
export const SILENT_MS = 15_000;

/**
 * The phone closes a connection that nobody used for five minutes, so after this rest a line begins with a new
 * one. (Longer than five minutes, because an answer may still have been read when its line was last used.)
 * Asked sooner, a line could answer from the same dead connection, and the five minutes would begin again.
 */
export const REST_MS = 6.5 * 60_000;

/** Time that only goes forward, also when the phone's clock is changed. In deep sleep it stands still, as those five minutes do. */
const steadyNow = () => performance.now();

/** Sends over `first`. While that is silent, over `second`, until `first` has rested. */
export function withSecondLine(first: Fetch, second: Fetch, now = steadyNow): Fetch {
  const line = (send: Fetch) => ({ send, open: 0, usedAt: -Infinity });
  const main = line(first);
  const spare = line(second);
  const rested = (l: typeof main) => l.open === 0 && now() - l.usedAt >= REST_MS;
  let onSpare = false;
  return async (input, init) => {
    if (onSpare && rested(main)) onSpare = false;
    const used = onSpare ? spare : main;
    used.open++;
    const silent = setTimeout(() => {
      if (used === main && rested(spare)) onSpare = true;
    }, SILENT_MS);
    try {
      return await used.send(input, init);
    } finally {
      clearTimeout(silent);
      used.open--;
      used.usedAt = now();
    }
  };
}
