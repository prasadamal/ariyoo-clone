import { router } from 'expo-router';
import { clearMomentDraft, clearMomentSort, loadMomentSort, saveMomentSort } from '../../lib/momentDraftStore';
import type { MomentSort } from '../../lib/momentSort';

/**
 * Between the journal and the page that sorts photos into moments. The journal lays the photos down here and opens the page;
 * coming back, it hears what was saved. They are also on the phone from the start, so a closed app or a reloaded page finds
 * them again.
 */
const desk = new Map<string, MomentSort>();
const outcomes = new Map<string, SortOutcome>();

export type SortOutcome = {
  /** Moments that are in the journal now. */
  saved: number;
  photos: number;
  /** What was in the moment box went with them. */
  boxSaved: boolean;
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

export async function savedFromDesk(tripId: string, moment: { photos: readonly unknown[]; fromBox: boolean }) {
  const so = outcomes.get(tripId) ?? { saved: 0, photos: 0, boxSaved: false };
  outcomes.set(tripId, { saved: so.saved + 1, photos: so.photos + moment.photos.length, boxSaved: so.boxSaved || moment.fromBox });
  if (moment.fromBox) await clearMomentDraft(tripId).catch(() => undefined);
}

/** The page was left (saved, cancelled, or with the back button): the desk is empty, and this is what came of it. */
export function leaveDesk(tripId: string): SortOutcome | null {
  const outcome = outcomes.get(tripId) ?? null;
  outcomes.delete(tripId);
  desk.delete(tripId);
  void clearMomentSort(tripId).catch(() => undefined);
  return outcome;
}
