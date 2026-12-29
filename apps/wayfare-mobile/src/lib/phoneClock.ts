/**
 * The phone's clock can be wrong by hours: set by hand, or set back by hand on arrival in another
 * country. What the server has to agree with is counted from the server's own time, which comes with
 * each of its answers. Pure, tested in __tests__/phone-clock.test.ts.
 */

/** How far the phone's clock was ahead of the server's at the server's last answer. */
let ahead = 0;

/** `date` is the answer's own Date header. */
export function noteServerTime(date: string | null | undefined, now = Date.now()) {
  const at = date ? Date.parse(date) : NaN;
  if (Number.isFinite(at)) ahead = now - at;
}

/** The server's time now, as of its last answer. A second or two early (the header has whole seconds), never late. */
export const serverNow = () => Date.now() - ahead;

/**
 * How long ago something happened, both by the phone's clock. A time still to come means the clock was
 * set back since. How long it really was is then unknown, and "long ago" is the safe answer: counted as
 * it stood, the backup and the live location waited for hours, until the clock had caught up.
 */
export const msSince = (at: number, now = Date.now()) => (at > now ? Infinity : now - at);
