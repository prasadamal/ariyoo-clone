/**
 * When a moment or an expense happened. Written up after the trip, both still belong on the day they
 * happened, not on the day they were typed in. Pure rules, tested in __tests__/when-rules.test.ts.
 */
import { formatDay, parseDay, toDayString } from './format';

/** The most days offered as chips (a long journey scrolls; a date beyond them isn't needed). */
export const MAX_DAY_CHOICES = 60;

export type DayChoice = { day: string; label: string };

/** "Day 2 · Today", "Day 1 · Yesterday", "Day 3 · Fri, 14 Aug"; without "Day" outside the journey's dates. */
export function dayLabel(day: string, startsOn: string | null | undefined, endsOn: string | null | undefined, now: Date = new Date()): string {
  const start = parseDay(startsOn);
  const at = parseDay(day);
  const index = start && at ? Math.round((at.getTime() - start.getTime()) / 86400000) : -1;
  const tripDay = index >= 0 && (!endsOn || day <= endsOn) ? `Day ${index + 1} · ` : '';
  const yesterday = toDayString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const name =
    day === toDayString(now) ? 'Today' : day === yesterday ? 'Yesterday' : formatDay(day, { weekday: true, year: day.slice(0, 4) !== String(now.getFullYear()) });
  return `${tripDay}${name}`;
}

/**
 * The days to choose from: every day of the journey (an open-ended one runs to today), plus today
 * when it falls outside them. Newest first, so today and the last days are nearest the thumb.
 *
 * `soFar`: only days up to today, for a moment. It can't happen in the future, and on a journey you are
 * on, the days still to come stood in front of the ones you want.
 */
export function dayChoices(
  startsOn: string | null | undefined,
  endsOn: string | null | undefined,
  now: Date = new Date(),
  { soFar = false }: { soFar?: boolean } = {}
): DayChoice[] {
  const today = toDayString(now);
  const start = parseDay(startsOn);
  const days: string[] = [];
  if (start) {
    const lastDay = endsOn ?? (today > toDayString(start) ? today : toDayString(start));
    const last = parseDay(soFar && lastDay > today ? today : lastDay) ?? start;
    for (let d = new Date(last); d >= start && days.length < MAX_DAY_CHOICES; d.setDate(d.getDate() - 1)) days.push(toDayString(d));
  }
  if (!days.includes(today)) days.unshift(today);
  days.sort((a, b) => b.localeCompare(a));
  return days.map(day => ({ day, label: dayLabel(day, startsOn, endsOn, now) }));
}

/**
 * The dates tapped on the journey's calendar. Only a first day tapped: there is no end date yet, the
 * journey goes on until it is ended. The same day tapped twice is a journey of one day.
 */
export function pickedRange(start: Date | null | undefined, end: Date | null | undefined): { startsOn: string | null; endsOn: string | null } {
  return { startsOn: start ? toDayString(start) : null, endsOn: start && end ? toDayString(end) : null };
}

/** Written up long after: this many days without a moment, and the journey didn't end today. */
const LONG_OVER_DAYS = 30;

/**
 * The last day of a journey without an end date, when you end it: today. But an old journey written up
 * now (its last moment is from more than a month ago) ended with that moment, not years later.
 */
export function lastDayOf(startsOn: string, lastMoment: Date | string | null | undefined, now: Date = new Date()): string {
  const today = toDayString(now);
  const written = lastMoment ? toDayString(new Date(lastMoment)) : null;
  const monthAgo = toDayString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - LONG_OVER_DAYS));
  const day = written && written >= startsOn && written < monthAgo ? written : today;
  return day < startsOn ? startsOn : day;
}

export type DayPart = 'Morning' | 'Noon' | 'Evening' | 'Night';

/** The times of day offered under a moment's time: what a tap sets, and when each one begins (minutes from midnight). */
export const DAY_PARTS: { label: DayPart; t: string; from: number }[] = [
  { label: 'Morning', t: '08:00', from: 5 * 60 },
  { label: 'Noon', t: '13:00', from: 12 * 60 },
  { label: 'Evening', t: '19:00', from: 17 * 60 },
  { label: 'Night', t: '22:00', from: 21 * 60 },
];

/** "22:52" → "Night", "16:10" → "Noon"; null while a time is only half typed. */
export function dayPartOf(clock: string): DayPart | null {
  const c = parseClock(clock);
  if (!c) return null;
  const at = c.h * 60 + c.m;
  // Before the morning begins it is still the night.
  return [...DAY_PARTS].reverse().find(p => at >= p.from)?.label ?? 'Night';
}

/** "18:05" → { h: 18, m: 5 }; anything else → null. */
export function parseClock(text: string): { h: number; m: number } | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text.trim());
  return m ? { h: Number(m[1]), m: Number(m[2]) } : null;
}

/** "18:05" for a moment's time on the phone's clock. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The moment's time from a day ("2026-08-14") and a clock time ("18:05"), on this phone's time zone. */
export function momentAt(day: string, clock: string): string | null {
  const d = parseDay(day);
  const c = parseClock(clock);
  if (!d || !c) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), c.h, c.m).toISOString();
}

/** A moment's time: the one you set, else its earliest photo's, else now. */
export function resolveMomentTime(chosen: string | null | undefined, photoTime: string | null | undefined, now: Date = new Date()): string {
  return chosen ?? photoTime ?? now.toISOString();
}

/** Why a chosen time can't be used (null when it can): a moment can't happen in the future. */
export function whenProblem(iso: string | null, now: Date = new Date()): string | null {
  if (!iso) return 'Use 24-hour time like 07:30 or 18:05.';
  // A minute of slack: "now" picked a moment ago is still fine.
  if (new Date(iso).getTime() > now.getTime() + 60_000) return 'That time hasn’t happened yet.';
  return null;
}

/** "Fri 14 Aug, 6:05 pm" (with the year when it isn't this year). */
export function whenLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
}

/**
 * The day a new expense goes on: today while the journey is on (or not started), its last day once
 * it is over, so money added after getting home lands inside the trip. You can always change it.
 */
export function defaultExpenseDay(startsOn: string | null | undefined, endsOn: string | null | undefined, now: Date = new Date()): string {
  const today = toDayString(now);
  if (endsOn && startsOn && today > endsOn) return endsOn;
  return today;
}
