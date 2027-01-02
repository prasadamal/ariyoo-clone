import { router } from 'expo-router';
import { clearMomentDraft, clearMomentSort, loadMomentSort, saveMomentSort } from '../../lib/momentDraftStore';
import { timeOf, type MomentSort, type SortMoment } from '../../lib/momentSort';
import type { Added } from '../../lib/tripDates';

/**
 * Between the journal and the page that sorts photos into moments. The journal lays the photos down here and opens the page;
 * coming back, it hears what was saved. They are also on the phone from the start, so a closed app or a reloaded page finds
 * them again.
 */
const desk = new Map<string, MomentSort>();
const outcomes = new Map<string, SortOutcome>();
/** The moment boxes that are open now, under the page: how each is emptied. */
const boxes = new Map<string, () => void>();

export type SortOutcome = {
  /** Moments that are in the journal now. */
  saved: number;
  photos: number;
  /** When each of them was, for the journey's dates. */
  added: Added[];
};

const openPage = (tripId: string) => router.push({ pathname: '/trip/sort/[id]', params: { id: tripId } } as never);

export function sortPhotos(tripId: string, sort: MomentSort) {
  desk.set(tripId, sort);
  outcomes.delete(tripId);
  void saveMomentSort(tripId, sort).catch(() => undefined);
  openPage(tripId);
}

/** Photos left on the desk when the app was closed: back to them. Answers whether there were any. */
export async function goOnSorting(tripId: string): Promise<boolean> {
  if (desk.has(tripId) || !(await loadMomentSort(tripId).catch(() => null))) return false;
  openPage(tripId);
  return true;
}

/** For the page: what lies there now, or null (then it is read from the phone). */
export const onDesk = (tripId: string) => desk.get(tripId) ?? null;

export function keepOnDesk(tripId: string, sort: MomentSort) {
  desk.set(tripId, sort);
  return saveMomentSort(tripId, sort).catch(() => undefined);
}

export async function savedFromDesk(tripId: string, moment: SortMoment, at: string, fallback: string | null) {
  const so = outcomes.get(tripId) ?? { saved: 0, photos: 0, added: [] };
  const known = !moment.photos.length || timeOf(moment, fallback) != null || moment.photos.some(p => p.fromCamera);
  outcomes.set(tripId, { saved: so.saved + 1, photos: so.photos + moment.photos.length, added: [...so.added, { id: moment.id, at, known }] });
  if (!moment.fromBox) return;
  // At once, not on the way back: left with another moment still unsaved, the journal would write its box down again.
  boxes.get(tripId)?.();
  await clearMomentDraft(tripId).catch(() => undefined);
}

/** For the journal: what empties its moment box once that is saved among the several. */
export function whenBoxSaved(tripId: string, empty: () => void) {
  boxes.set(tripId, empty);
  return () => {
    if (boxes.get(tripId) === empty) boxes.delete(tripId);
  };
}

/** The page was left (saved, cancelled, or with the back button): the desk is empty, and this is what came of it. */
export function leaveDesk(tripId: string): SortOutcome | null {
  const outcome = outcomes.get(tripId) ?? null;
  outcomes.delete(tripId);
  desk.delete(tripId);
  void clearMomentSort(tripId).catch(() => undefined);
  return outcome;
}
