/**
 * A second line to the server. Android sends all of the app's requests over one open connection. When that
 * dies without saying so (a tunnel, a hill road, a network that forgot it), the time limit (timeLimit.ts)
 * ends the request, but not the connection: every retry went into the same dead one and, by using it, kept
 * the phone from closing it. A stopped live link went on showing its last place, and the backup waited,
 * for a quarter of an hour and longer. Now the next requests go over a line of their own until the first
 * is as good as new. Pure, tested in __tests__/second-line.test.ts.
 */
import { msSince } from './phoneClock';

type Fetch = typeof globalThis.fetch;

/** No answer has begun after this long: the connection may be dead. */
export const SILENT_MS = 15_000;

/**
 * The phone closes a connection that nobody used for five minutes, so after this rest the first line begins
 * with a new one. (Longer than five minutes, because an answer may still have been read when it was last used.)
 * Asked sooner, it could answer from the same dead connection, and the five minutes would begin again.
 */
export const REST_MS = 6.5 * 60_000;

/** Time that only goes forward, also when the phone's clock is changed. In deep sleep it stands still, as those five minutes do. */
const steadyNow = () => performance.now();

/** Sends over `first`. Once that was silent, over `second`, until `first` has rested and answers again. */
export function withSecondLine(first: Fetch, second: Fetch, now = steadyNow): Fetch {
  let silent = false;
  let usedAt = 0;
  /** When each request was asked that still waits for the first line. */
  const waiting: { at: number }[] = [];
  // Read from the clock, not told by a timer: off the screen Android stops the app's timers between two positions.
  const tooLong = (asked: { at: number }) => msSince(asked.at) >= SILENT_MS;
  return async (input, init) => {
    if (waiting.some(tooLong)) silent = true;
    // After the rest one request tries the first line; the others don't wait for what comes of it.
    if (silent && (waiting.length > 0 || now() - usedAt < REST_MS)) return second(input, init);
    const asked = { at: Date.now() };
    waiting.push(asked);
    try {
      const answer = await first(input, init);
      silent = false;
      return answer;
    } catch (error) {
      if (tooLong(asked)) silent = true;
      throw error;
    } finally {
      waiting.splice(waiting.indexOf(asked), 1);
      usedAt = now();
    }
  };
}
