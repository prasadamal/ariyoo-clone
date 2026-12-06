import { toDayString } from './format';

/**
 * When a new moment happened, if you didn't say (pure, unit-tested). Writing in a journey that's
 * already over (added later, or written up after you got home), or looking at an earlier day of
 * it, puts the moment on that day instead of today, so it lands where you were looking. The clock
 * time is now's, so moments written one after another keep their order. Null = now.
 */
export function defaultMomentTime(o: { day: string | null; startsOn: string | null; endsOn: string | null; now?: Date }): string | null {
  const now = o.now ?? new Date();
  const today = toDayString(now);
  const isDay = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const start = o.startsOn?.slice(0, 10) ?? null;
  let day: string | null = null;
  if (isDay(o.day) && o.day < today) day = o.day;
  else if (o.day === 'pre' && isDay(start) && start <= today) {
    // The pre-trip page of a journey that has started: the day before it.
    const [y, m, d] = start.split('-').map(Number);
    day = toDayString(new Date(y, m - 1, d - 1, 12));
  } else if (o.day == null && o.endsOn && o.endsOn.slice(0, 10) < today && isDay(start)) day = start;
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, now.getHours(), now.getMinutes(), 0, 0).toISOString();
}
