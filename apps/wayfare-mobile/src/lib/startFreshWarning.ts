import { DEVICE } from './device';

/**
 * "Start fresh here" deletes the other account's journals from this phone. With cloud backup a
 * choice, some may never have left the phone, so say what will be lost for good before doing it.
 * Null when everything is backed up (nothing is lost: it comes back when that account signs in).
 */
export function startFreshWarning(n: { trips: number; moments: number; changes: number }): string | null {
  if (n.trips <= 0 && n.moments <= 0 && n.changes <= 0) return null;
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const parts = [n.trips > 0 ? plural(n.trips, 'journey', 'journeys') : '', n.moments > 0 ? plural(n.moments, 'moment', 'moments') : ''].filter(Boolean);
  const what = parts.length ? parts.join(' and ') : 'Some changes';
  return (
    `${what} from the other account ${parts.length === 1 && (n.trips === 1 || (!n.trips && n.moments === 1)) ? 'is' : 'are'} only on this ${DEVICE} and ` +
    'never backed up. Starting fresh deletes them for good.\n\n' +
    'To keep them, tap Cancel, sign out, sign in with that account and back up first.'
  );
}
