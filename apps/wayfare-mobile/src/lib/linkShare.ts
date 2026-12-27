/**
 * How long Wayfare holds on to a position that Android hands over while the app is off the screen. Android counts
 * that time. Since version 16 an app gets half an hour of it a day (a quarter when it is opened less often), also while
 * its location service runs; only on a charger there is no limit
 * (developer.android.com/topic/performance/power/power-details). Once it is used up, Android refuses the next positions
 * without a word, and the route has a hole.
 *
 * Writing a position down takes a moment. Sending it to a live link took up to twenty seconds without signal, again and
 * again: after three quarters of an hour the time was gone. Now the link has a small share, and the rest is the route's.
 * Pure, tested in __tests__/link-share.test.ts.
 */
import { msSince } from './phoneClock';
import { within } from './timeLimit';

/** Enough for an answer on a normal connection. A slower one is still taken when it comes. */
export const HOLD_MS = 2_000;
/** The live link's share of a day. */
export const SHARE_MS = 5 * 60_000;
const DAY_MS = 24 * 3600_000;

/** Waits for `sent`, but not longer than the link's share allows. What was begun goes on. */
export function createLinkShare(now = () => Date.now()) {
  let since = -Infinity;
  let held = 0;
  return async (sent: Promise<unknown>) => {
    if (msSince(since, now()) >= DAY_MS) { since = now(); held = 0; }
    const most = Math.min(HOLD_MS, SHARE_MS - held);
    if (most <= 0) return;
    const began = now();
    await within(sent, most);
    held += Math.min(msSince(began, now()), most);
  };
}
