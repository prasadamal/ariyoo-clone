/**
 * How long Wayfare holds on to a position that Android hands over while the app is off the screen. Android counts
 * that time: since version 16 half an hour of it a day, or 15 minutes when the app wasn't opened for a while, also
 * while its location service runs. Only on a charger there is no limit
 * (developer.android.com/topic/performance/power/power-details). Once it is used up, Android refuses the next
 * positions without a word, and the route has a hole.
 *
 * Writing a position down takes a moment. But first it waited for a photo on its way to the backup, and then for the
 * live link, up to twenty seconds without signal, again and again: within an hour the time was gone. Now Wayfare lets
 * go early, and the work goes on by itself: the location service keeps the app running.
 * Pure, tested in __tests__/position-hold.test.ts.
 */
import { msSince } from './phoneClock';
import { within } from './timeLimit';

/** Enough for an answer on a normal connection. */
export const HOLD_MS = 2_000;
/** Wayfare's own limit for a day, well below Android's. */
export const DAILY_HOLD_MS = 5 * 60_000;
const DAY_MS = 24 * 3600_000;

/** Waits for `work`, but no longer than that. */
export function createPositionHold(now = () => Date.now()) {
  let since = -Infinity;
  let held = 0;
  return async (work: Promise<unknown>) => {
    if (msSince(since, now()) >= DAY_MS) { since = now(); held = 0; }
    const most = Math.min(HOLD_MS, DAILY_HOLD_MS - held);
    if (most <= 0) { work.catch(() => undefined); return; }
    const began = now();
    await within(work, most);
    held += Math.min(msSince(began, now()), most);
  };
}
