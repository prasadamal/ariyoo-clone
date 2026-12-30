/**
 * Photos chosen together, sorted into moments by the time they were taken. Pure: unit-tested.
 * 10:30, 10:32, 10:34 are one stop; 11:30 is the next one.
 */
import { toDayString } from './format';
import { MAX_PHOTOS_PER_MOMENT } from './shareInRules';
import { MAX_VIDEOS_PER_MOMENT } from './videoRules';

/** This long without a photo, and the next one starts a new moment (the owner's choice, 30 December 2026). */
export const PAUSE_MINUTES = 20;

/** Photos one turn at the picker may bring: enough for a day out, and still quick to hand over. */
export const MAX_PHOTOS_AT_ONCE = 30;

type Timed = { takenAt?: string | null; video?: unknown };

const time = (p: Timed) => (p.takenAt ? Date.parse(p.takenAt) : NaN);
const clips = (photos: readonly Timed[]) => photos.filter(p => p.video).length;

/** Whether one more photo or clip fits a moment. */
export const hasRoomFor = (photos: readonly Timed[], more: Timed) =>
  photos.length < MAX_PHOTOS_PER_MOMENT && (!more.video || clips(photos) < MAX_VIDEOS_PER_MOMENT);

/** Whether these photos all fit into one moment. */
export const fitsOneMoment = (photos: readonly Timed[]) => photos.length <= MAX_PHOTOS_PER_MOMENT && clips(photos) <= MAX_VIDEOS_PER_MOMENT;

/** The photos in the order they were taken; those that don't say when come last, in the order they were chosen. */
export function inOrder<T extends Timed>(photos: readonly T[]): T[] {
  const at = (p: T) => (Number.isFinite(time(p)) ? time(p) : Number.POSITIVE_INFINITY);
  return photos.map((p, i) => ({ p, i })).sort((a, b) => (at(a.p) === at(b.p) ? a.i - b.i : at(a.p) - at(b.p))).map(x => x.p);
}

/**
 * One list for each moment, the earliest first. A new moment starts after the pause, on another day, or when the last one
 * is full. Photos that don't say when they were taken (a screenshot, a picture from a chat) stay together, at the end.
 */
export function sortIntoMoments<T extends Timed>(photos: readonly T[], pauseMinutes = PAUSE_MINUTES): T[][] {
  const out: T[][] = [];
  let last: number | null = null;
  for (const p of inOrder(photos)) {
    const at = Number.isFinite(time(p)) ? time(p) : null;
    const now = out[out.length - 1];
    const goesOn =
      now &&
      hasRoomFor(now, p) &&
      (at === null ? last === null : last !== null && at - last <= pauseMinutes * 60_000 && toDayString(new Date(at)) === toDayString(new Date(last)));
    if (goesOn) now.push(p);
    else out.push([p]);
    last = at;
  }
  return out;
}

/**
 * Whether these photos are worth sorting: from more than one time, or too many for one moment. One picture without a time
 * among photos of the same stop is not a reason to ask anything.
 */
export function comesInSeveral(photos: readonly Timed[]): boolean {
  return !fitsOneMoment(photos) || sortIntoMoments(photos.filter(p => Number.isFinite(time(p)))).length > 1;
}
