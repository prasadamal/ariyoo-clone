/**
 * The dates of a journey follow what is in it (the owner's rule, 2 January 2027): nothing in it yet is a plan, and with the
 * first photo or moment the dates become theirs; more of them, and the dates move along. Dates chosen by hand stay, unless
 * everything that was added is from other days. Pure: unit-tested. What is stored: tripDates.ts.
 */
import { formatDateRange, formatDay, parseDay, toDayString } from './format';

export type Dates = { starts_on: string | null; ends_on: string | null };

/** What this phone knows about where a journey's dates came from. */
export type DatesNote = {
  /** things: set from what is in the journey. hand: chosen by the person. no: they took such dates back, so leave them alone. */
  by?: 'things' | 'hand' | 'no';
  /** The dates that were set from things. Changed since (here or on another phone)? Then they are somebody's own choice. */
  dates?: string;
  /** Dates offered once already: the same offer isn't made again. */
  offered?: string;
  /** Moments whose pictures don't say when they were taken (a screenshot, one from a chat): they stand on the day they were added. */
  untimed?: string[];
};

/** A day this far from the others is asked about first: a wrong camera clock, or a picture of another journey. */
export const FAR_DAYS = 30;
/** A journey whose last moment is this young may still be going on: what is written now belongs to now. */
const STILL_ON_DAYS = 14;
/** What is added in the week before a journey is about getting ready for it (the journal shows it as Pre-trip). */
const GETTING_READY_DAYS = 7;

export const datesKey = (d: Dates) => `${d.starts_on ?? ''}|${d.ends_on ?? ''}`;
const same = (a: Dates, b: Dates | null) => Boolean(b) && datesKey(a) === datesKey(b!);
const NONE: Dates = { starts_on: null, ends_on: null };

const shift = (day: string, by: number) => {
  const d = parseDay(day)!;
  return toDayString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + by));
};
const apart = (a: string, b: string) => Math.round((parseDay(b)!.getTime() - parseDay(a)!.getTime()) / 86_400_000);
const clean = (days: readonly (string | null | undefined)[], today: string) =>
  [...new Set(days.filter((d): d is string => Boolean(d && parseDay(d)) && d! <= today))].sort();

/** From the first day to the last. Without an end while the last one is today or yesterday: the journey may still be going on. */
export function datesOf(days: readonly string[], today: string, finished = false): Dates | null {
  const all = clean(days, today);
  if (!all.length) return null;
  const last = all[all.length - 1];
  return { starts_on: all[0], ends_on: !finished && last >= shift(today, -1) ? null : last };
}

export const followsThings = (now: Dates, note: DatesNote) => note.by === 'things' && note.dates === datesKey(now);

type Plan = { do: 'none' } | { do: 'set' | 'offer'; dates: Dates };

/**
 * What happens to the dates when something was added. `before` and `added`: the days of what was there and of what came, without
 * those that don't say when they were. `finished`: the journey was marked complete.
 */
export function datesAfterAdding(o: { now: Dates; note: DatesNote; before: readonly string[]; added: readonly string[]; today: string; finished?: boolean }): Plan {
  const { now, note, today, finished = false } = o;
  const added = clean(o.added, today);
  const before = clean(o.before, today);
  if (!added.length || note.by === 'no') return { do: 'none' };
  const plan = (kind: 'set' | 'offer', dates: Dates | null): Plan =>
    !dates || same(now, dates) || (kind === 'offer' && note.offered === datesKey(dates)) ? { do: 'none' } : { do: kind, dates };

  if (!now.starts_on && !now.ends_on) {
    const all = clean([...before, ...added], today);
    const far = all.some((d, i) => i > 0 && apart(all[i - 1], d) > FAR_DAYS);
    return plan(far ? 'offer' : 'set', datesOf(all, today, finished));
  }

  // Set from things on another phone of yours: nothing was noted here, but they fit what is in it to the day.
  if (followsThings(now, note) || (!note.by && same(now, datesOf(before, today, finished)))) {
    const first = now.starts_on ?? added[0];
    const last = now.ends_on ?? today;
    const far = apart(added[0], first) > FAR_DAYS || apart(last, added[added.length - 1]) > FAR_DAYS;
    return plan(far ? 'offer' : 'set', datesOf([...before, ...added, first, now.ends_on ?? first], today, finished));
  }

  // Chosen by hand.
  const inside = (d: string) => (!now.starts_on || d >= now.starts_on) && (!now.ends_on || d <= now.ends_on);
  const outside = added.filter(d => !inside(d));
  if (!outside.length) return { do: 'none' };
  const toCome = Boolean(now.starts_on && now.starts_on > today);
  if (toCome && outside[outside.length - 1] >= shift(today, -GETTING_READY_DAYS)) return { do: 'none' };
  if (![...before, ...added].some(inside)) {
    // Nothing in it is from the chosen days: they were only the plan. One still to come is never moved without asking.
    return plan(before.length || toCome ? 'offer' : 'set', datesOf([...before, ...added], today, finished));
  }
  const all = [...before, ...added, ...(now.starts_on ? [now.starts_on] : []), ...(now.ends_on ? [now.ends_on] : [])].sort();
  return plan('offer', { starts_on: all[0], ends_on: now.ends_on ? all[all.length - 1] : null });
}

/** After a moment was deleted or got another day: dates that came from what is in the journey fit it again. None left: a plan again. */
export function datesAfterChange(now: Dates, note: DatesNote, days: readonly string[], today: string, finished = false): Dates | null {
  if (!followsThings(now, note)) return null;
  const next = datesOf(days, today, finished) ?? NONE;
  return same(now, next) ? null : next;
}

/** When the journey is opened: what a Trip Partner added counts too, and one without news for two days gets its last day. */
export function datesOnOpening(now: Dates, note: DatesNote, days: readonly string[], today: string, finished = false): Dates | null {
  if (!followsThings(now, note) || !now.starts_on) return null;
  const near = clean(days, today).filter(d => apart(d, now.starts_on!) <= FAR_DAYS && apart(now.ends_on ?? today, d) <= FAR_DAYS);
  const next = datesOf([...near, now.starts_on, now.ends_on ?? now.starts_on], today, finished);
  return !next || same(now, next) ? null : next;
}

/** Dates that came from things and ended lately: what is written now is from now, not from the first day of a journey long over. */
export const mayStillBeOn = (now: Dates, note: DatesNote, today: string) =>
  followsThings(now, note) && Boolean(now.ends_on && now.ends_on >= shift(today, -STILL_ON_DAYS));

/** "27–29 Dec 2026", or "from 1 Jan 2027" while it goes on. */
export const datesInWords = (d: Dates) => (d.starts_on && !d.ends_on ? `from ${formatDay(d.starts_on, { year: true })}` : formatDateRange(d.starts_on, d.ends_on));
