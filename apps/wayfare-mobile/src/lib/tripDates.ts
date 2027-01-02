import AsyncStorage from '@react-native-async-storage/async-storage';
import { canEditTrip } from './crewRules';
import { isEverydayTrip } from './everydayMemories';
import { toDayString } from './format';
import { daysInTrip, getTrip, updateTrip, type LocalTrip } from './localDb';
import {
  datesAfterAdding,
  datesAfterChange,
  datesInWords,
  datesKey,
  datesOnOpening,
  followsThings,
  mayStillBeOn,
  type Dates,
  type DatesNote,
} from './tripDatesRules';
import { isCollectionJourney } from './tripList';

/**
 * The dates of a journey follow what is in it: the rules are in tripDatesRules.ts. Whether dates came from things or from the
 * person is noted on this phone only; the dates themselves are synced like any other change of the journey.
 */
const PREFIX = 'wayfare_trip_dates_';
const key = (tripId: string) => PREFIX + tripId;

async function noteOf(tripId: string): Promise<DatesNote> {
  try {
    const v: unknown = JSON.parse((await AsyncStorage.getItem(key(tripId))) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as DatesNote) : {};
  } catch {
    return {};
  }
}
const keepNote = (tripId: string, note: DatesNote) => AsyncStorage.setItem(key(tripId), JSON.stringify(note));

/** Removing journals from the phone removes these notes too. */
export async function clearTripDates() {
  const keys = (await AsyncStorage.getAllKeys().catch(() => [] as readonly string[])).filter(k => k.startsWith(PREFIX));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

// One after the other: two moments saved at the same time must not both start from the old dates.
let line: Promise<unknown> = Promise.resolve();
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const next = line.then(job, job);
  line = next.catch(() => undefined);
  return next;
}

/** Your own journeys (or as an admin). The everyday journal has no dates, and a Collection is no stay from one day to another. */
const canFollow = (trip: LocalTrip | null): trip is LocalTrip => Boolean(trip && canEditTrip(trip) && !isEverydayTrip(trip) && !isCollectionJourney(trip));
const datesIn = (trip: LocalTrip): Dates => ({ starts_on: trip.starts_on || null, ends_on: trip.ends_on || null });
const today = () => toDayString(new Date());
const dayOf = (at: string) => toDayString(new Date(at));
const finished = (trip: LocalTrip) => trip.status === 'completed';

async function daysOf(tripId: string, note: DatesNote, without: ReadonlySet<string> = new Set()) {
  const { moments, route } = await daysInTrip(tripId);
  const untimed = new Set(note.untimed);
  return [...moments.filter(m => !untimed.has(m.id) && !without.has(m.id)).map(m => dayOf(m.recorded_at)), ...route.map(dayOf)];
}

/** Something that came into a journey. `known: false`: its pictures don't say when they were taken. */
export type Added = { id?: string; at: string; known?: boolean };

/** What happened to the dates, in words for a message, and the button beside them. */
export type DatesNews = { kind: 'set' | 'offer'; said: string; label: string; act: () => Promise<void> };

const NO_TIME = 'These pictures don’t say when they were taken, so the dates stay open.';

async function put(tripId: string, dates: Dates, note: DatesNote) {
  await updateTrip(tripId, dates);
  await keepNote(tripId, { ...note, by: 'things', dates: datesKey(dates), offered: undefined });
}

/** After something was added: moves the dates along, or answers with an offer to. Null: nothing to say. Never throws: the moment is saved. */
export function datesFollow(tripId: string, added: readonly Added[], { offers = true }: { offers?: boolean } = {}): Promise<DatesNews | null> {
  return inLine(async (): Promise<DatesNews | null> => {
    const trip = await getTrip(tripId);
    if (!canFollow(trip)) return null;
    let note = await noteOf(tripId);
    const unknown = added.filter(a => a.known === false && a.id).map(a => a.id!);
    if (unknown.length) {
      note = { ...note, untimed: [...new Set([...(note.untimed ?? []), ...unknown])] };
      await keepNote(tripId, note);
    }
    const now = datesIn(trip);
    const ids = new Set(added.flatMap(a => a.id ?? []));
    const plan = datesAfterAdding({
      now, note, today: today(), finished: finished(trip),
      before: await daysOf(tripId, note, ids),
      added: added.filter(a => a.known !== false).map(a => dayOf(a.at)),
    });
    if (plan.do === 'none') {
      const undated = !now.starts_on && !now.ends_on;
      return undated && note.by !== 'no' && added.length && unknown.length === added.length ? { kind: 'offer', said: NO_TIME, label: 'OK', act: async () => undefined } : null;
    }
    if (plan.do === 'offer') {
      if (!offers) return null;
      await keepNote(tripId, { ...note, offered: datesKey(plan.dates) });
      const had = now.starts_on || now.ends_on;
      return {
        kind: 'offer',
        said: had ? `Some of this is from other days than the journey. Move its dates to ${datesInWords(plan.dates)}?` : `Dates for this journey: ${datesInWords(plan.dates)}?`,
        label: had ? 'Move' : 'Use them',
        act: () => inLine(async () => put(tripId, plan.dates, await noteOf(tripId))),
      };
    }
    await put(tripId, plan.dates, note);
    return {
      kind: 'set',
      said: `${now.starts_on || now.ends_on ? 'Dates now' : 'Dates set:'} ${datesInWords(plan.dates)}.`,
      label: 'Undo',
      act: () =>
        inLine(async () => {
          const since = await getTrip(tripId);
          // Changed again meanwhile: that change is newer than this way back.
          if (!since || datesKey(datesIn(since)) !== datesKey(plan.dates)) return;
          await updateTrip(tripId, now);
          await keepNote(tripId, { ...(await noteOf(tripId)), by: 'no', dates: undefined });
        }),
    };
  }).catch(() => null);
}

/** After a moment was deleted or got another day. `at`: its new day, for dates that don't follow yet. */
export async function datesAfterMoment(tripId: string, entryId: string, at: string | null): Promise<DatesNews | null> {
  const followed = await inLine(async () => {
    const trip = await getTrip(tripId);
    if (!canFollow(trip)) return false;
    let note = await noteOf(tripId);
    // Its time was set by hand now, or it is gone: either way it is no longer one without a time.
    if (note.untimed?.includes(entryId)) {
      note = { ...note, untimed: note.untimed.filter(id => id !== entryId) };
      await keepNote(tripId, note);
    }
    if (!followsThings(datesIn(trip), note)) return false;
    const next = datesAfterChange(datesIn(trip), note, await daysOf(tripId, note), today(), finished(trip));
    if (next) await put(tripId, next, note);
    return true;
  }).catch(() => true);
  return followed || !at ? null : datesFollow(tripId, [{ id: entryId, at }]);
}

/** The journey as it is opened: its dates may have moved on meanwhile (see datesOnOpening). Not while its route is being recorded. */
export function datesUpToDate(trip: LocalTrip, recording: boolean): Promise<LocalTrip> {
  return inLine(async () => {
    if (!canFollow(trip) || recording) return trip;
    const note = await noteOf(trip.id);
    if (!followsThings(datesIn(trip), note)) return trip;
    const next = datesOnOpening(datesIn(trip), note, await daysOf(trip.id, note), today(), finished(trip));
    if (!next) return trip;
    await put(trip.id, next, note);
    return (await getTrip(trip.id)) ?? trip;
  }).catch(() => trip);
}

/** The person chose dates, or took them away: then what is in the journey (if anything) sets them anew. */
export async function datesByHand(tripId: string, dates: Dates): Promise<DatesNews | null> {
  const all = await inLine(async () => {
    const { untimed } = await noteOf(tripId);
    if (dates.starts_on || dates.ends_on) {
      await keepNote(tripId, { by: 'hand', untimed });
      return [];
    }
    await keepNote(tripId, { untimed });
    const { moments } = await daysInTrip(tripId);
    return moments.filter(m => !untimed?.includes(m.id)).map(m => ({ id: m.id, at: m.recorded_at }));
  }).catch(() => []);
  return all.length ? datesFollow(tripId, all) : null;
}

/** Whether a moment written now belongs to now, although the journey's last day is over. */
export async function writtenNowIsNow(trip: LocalTrip): Promise<boolean> {
  return mayStillBeOn(datesIn(trip), await noteOf(trip.id), today());
}
