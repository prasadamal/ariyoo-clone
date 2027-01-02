import { daysUntil, tripPhase } from './format';

/** Pure helpers for the Journeys list (unit-tested). */

export type TripFilter = 'all' | 'upcoming' | 'past';

type TripLike = { id: string; status: string; starts_on: string | null; ends_on: string | null };

/** The journey to show on top: on the road now, or the next one coming up (soonest first). */
export function pickNextUp<T extends TripLike>(trips: T[], today = new Date()): T | null {
  const candidates = trips
    .filter(t => t.status !== 'completed' && ['upcoming', 'ongoing'].includes(tripPhase(t.starts_on, t.ends_on, today)))
    .sort((a, b) => (a.starts_on ?? '').localeCompare(b.starts_on ?? ''));
  return candidates[0] ?? null;
}

/** The list under it: never the one already shown on top, then the chosen filter. */
export function applyTripFilter<T extends TripLike>(trips: T[], filter: TripFilter, nextUpId: string | null, today = new Date()): T[] {
  const rest = nextUpId ? trips.filter(t => t.id !== nextUpId) : trips;
  if (filter === 'all') return rest;
  return rest.filter(t => {
    const phase = tripPhase(t.starts_on, t.ends_on, today);
    if (filter === 'upcoming') return t.status !== 'completed' && phase !== 'past';
    return t.status === 'completed' || phase === 'past';
  });
}

export type TripStatus = 'ongoing' | 'upcoming' | 'completed';

/** A journey of the type Collection (picked in Type of journey; dates don't make one). */
export function isCollectionJourney(t: { trip_type?: string | null }): boolean {
  return t.trip_type === 'collection';
}

/** What a journey's tile chip says: Collection in place of On Going or Coming Soon; Completed stays. */
export function chipKind(t: TripLike & { trip_type?: string | null }, status: TripStatus): TripStatus | 'collection' {
  return isCollectionJourney(t) && status !== 'completed' ? 'collection' : status;
}
export type DatedTrip = TripLike & { updated_at?: string | null };

/** On the road, coming up (dated or still a plan), or done. */
export function tripStatus(t: TripLike, today = new Date()): TripStatus {
  if (t.status === 'completed') return 'completed';
  const phase = tripPhase(t.starts_on, t.ends_on, today);
  if (phase === 'ongoing') return 'ongoing';
  if (phase === 'past') return 'completed';
  return 'upcoming';
}

export type MomentOrder = 'newest' | 'oldest';

/**
 * Which moments stand on top when a journey is opened: on the road the newest, and once it is over the story from its first day.
 * The order someone chose in this journey (momentOrder.ts) goes before both.
 */
export function opensNewestFirst(t: TripLike, chosen: MomentOrder | null, today = new Date()): boolean {
  return chosen ? chosen === 'newest' : tripStatus(t, today) !== 'completed';
}

/**
 * The three tiles on top of Journeys: the journey you're on, the next one coming up (dated ones
 * before undated plans) and the one that ended most recently. Any of them may be missing.
 * A journey you pinned takes its group's tile (the most recently pinned one, when there are several).
 */
export function featuredTrips<T extends DatedTrip>(trips: T[], today = new Date(), pins: string[] = []) {
  const by = (s: TripStatus) => trips.filter(t => tripStatus(t, today) === s);
  const pinnedIn = (list: T[]) => {
    const id = pins.find(p => list.some(t => t.id === p));
    return id ? list.find(t => t.id === id) ?? null : null;
  };
  const on = by('ongoing');
  const next = by('upcoming');
  const done = by('completed');
  const ongoing = pinnedIn(on) ?? on.sort((a, b) => (a.starts_on ?? '').localeCompare(b.starts_on ?? ''))[0] ?? null;
  const upcoming =
    pinnedIn(next) ??
    next.sort((a, b) => {
      if (!a.starts_on !== !b.starts_on) return a.starts_on ? -1 : 1;
      return (a.starts_on ?? a.updated_at ?? '').localeCompare(b.starts_on ?? b.updated_at ?? '');
    })[0] ??
    null;
  const completed = pinnedIn(done) ?? done.sort((a, b) => (b.ends_on ?? b.starts_on ?? '').localeCompare(a.ends_on ?? a.starts_on ?? ''))[0] ?? null;
  return { ongoing, upcoming, completed };
}

/** Pinned journeys first (the most recently pinned on top), then the rest in their own order. */
export function pinnedFirst<T extends { id: string }>(list: T[], pins: string[]): T[] {
  if (!pins.length) return list;
  const rank = new Map(pins.map((id, i) => [id, i]));
  const pinned = list.filter(t => rank.has(t.id)).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  return [...pinned, ...list.filter(t => !rank.has(t.id))];
}

/** Every journey, most recent first (by start date; undated plans by when they were last edited). */
export function recentFirst<T extends DatedTrip>(trips: T[]): T[] {
  const key = (t: T) => t.starts_on ?? (t.updated_at ?? '').slice(0, 10);
  return [...trips].sort((a, b) => key(b).localeCompare(key(a)));
}

/** How many journeys are in each group (the featured tiles show a stack when there's more than one). */
export function statusCounts<T extends TripLike>(trips: T[], today = new Date()): Record<TripStatus, number> {
  const out: Record<TripStatus, number> = { ongoing: 0, upcoming: 0, completed: 0 };
  for (const t of trips) out[tripStatus(t, today)]++;
  return out;
}

/**
 * One group's journeys, as its list shows them: pinned ones first, then on the road and coming up
 * soonest first, finished newest first.
 */
export function statusTrips<T extends DatedTrip>(trips: T[], status: TripStatus, today = new Date(), pins: string[] = []): T[] {
  const list = trips.filter(t => tripStatus(t, today) === status);
  if (status === 'completed') return pinnedFirst(list.sort((a, b) => (b.ends_on ?? b.starts_on ?? '').localeCompare(a.ends_on ?? a.starts_on ?? '')), pins);
  return pinnedFirst(
    list.sort((a, b) => {
      if (!a.starts_on !== !b.starts_on) return a.starts_on ? -1 : 1;
      return (a.starts_on ?? a.updated_at ?? '').localeCompare(b.starts_on ?? b.updated_at ?? '');
    }),
    pins
  );
}

/**
 * The big number on the right of every journey tile: days to go, the day you're on, or how long
 * the trip was. Always something, also for journeys without dates or marked complete early.
 */
/** The big number on a tile; null when the journey has no dates (the corner stays empty, no divider). */
export function tileCount(t: TripLike, today = new Date()): { value: string; caption: string } | null {
  const status = tripStatus(t, today);
  const until = daysUntil(t.starts_on, today);
  const length = t.starts_on ? (t.ends_on ? Math.max(1, (daysUntil(t.ends_on, today) ?? 0) - (until ?? 0) + 1) : 1) : null;
  if (status === 'upcoming') {
    if (until == null) return null;
    if (until <= 0) return { value: 'Today', caption: 'starts' };
    return { value: String(until), caption: `day${until === 1 ? '' : 's'} to go` };
  }
  if (status === 'ongoing') {
    if (until == null) return null;
    const day = -until + 1;
    return { value: `Day ${day}`, caption: t.ends_on && length ? `of ${length}` : 'on the road' };
  }
  if (length) return { value: String(length), caption: 'day trip' };
  return null;
}

/** One tile on Journeys: a journey on its own (count 1), or a group of journeys with the same status. */
export type HomeTile<T> = { trip: T; status: TripStatus; count: number };

/**
 * The tiles on top of Journeys. When every journey fits (as many as `slots`), each gets its own tile
 * and nothing is grouped. Otherwise only as much as needed folds into a group tile, finished journeys
 * first, then the ones coming up, then the ones on the road, so the screen is always full: with three
 * on the road and one coming up, the one on the road that leads (pinned, else the one that started
 * first) keeps its own tile, the other two share a tile, and the one coming up has its own.
 * Order: on the road, coming up, done; a group tile follows its kind's own tiles.
 */
export function homeTiles<T extends DatedTrip>(trips: T[], slots = 3, today = new Date(), pins: string[] = []): HomeTile<T>[] {
  const order: TripStatus[] = ['ongoing', 'upcoming', 'completed'];
  const groups = Object.fromEntries(order.map(s => [s, statusTrips(trips, s, today, pins)])) as Record<TripStatus, T[]>;
  // How many of each kind fold into its group tile (0 = none; otherwise at least 2).
  const folded: Record<TripStatus, number> = { ongoing: 0, upcoming: 0, completed: 0 };
  let excess = trips.length - Math.max(1, slots);
  for (const s of ['completed', 'upcoming', 'ongoing'] as TripStatus[]) {
    if (excess <= 0) break;
    const m = Math.min(excess, groups[s].length - 1);
    if (m <= 0) continue;
    folded[s] = m + 1;
    excess -= m;
  }
  return order.flatMap(s => {
    const list = groups[s];
    const own = list.length - folded[s];
    const tiles: HomeTile<T>[] = list.slice(0, own).map(t => ({ trip: t, status: s, count: 1 }));
    if (folded[s]) tiles.push({ trip: list[own], status: s, count: folded[s] });
    return tiles;
  });
}
