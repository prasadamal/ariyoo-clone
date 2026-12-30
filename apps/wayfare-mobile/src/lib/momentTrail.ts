/**
 * A journey's trail from its pinned moments, for the Route tab when no route was recorded (pure;
 * tested in __tests__/moment-trail.test.ts). It joins the moments in the order they were written,
 * on the journey's own days only, and is always shown as a trail, never as a recorded route: it
 * gives no distance toward Hardcore or Legendary. Only the journey's own traveller: moments of Trip Partners have an author, and
 * joining theirs would draw a zigzag nobody walked.
 */
import { onJourneyDays } from './evidence';
import { haversineM, type LatLng } from './geo';

type Entry = { recorded_at?: string | null; latitude?: number | null; longitude?: number | null; author_id?: string | null };
type Trip = { starts_on?: string | null; ends_on?: string | null };

/** Steps shorter than this (two moments at the same café) don't add distance, as in travelStats. */
export const TRAIL_MIN_STEP_M = 50;

export function momentTrail(entries: readonly Entry[], trip: Trip): { points: LatLng[]; km: number } {
  const pinned = entries
    .filter(e => !e.author_id)
    .filter(e => e.latitude != null && e.longitude != null && Number.isFinite(e.latitude) && Number.isFinite(e.longitude))
    .filter(e => onJourneyDays(e.recorded_at, trip))
    .map(e => ({ at: e.recorded_at ? Date.parse(e.recorded_at) : NaN, p: { latitude: e.latitude as number, longitude: e.longitude as number } }))
    .filter(x => Number.isFinite(x.at))
    .sort((a, b) => a.at - b.at)
    .map(x => x.p);
  let m = 0;
  for (let i = 1; i < pinned.length; i++) {
    const step = haversineM(pinned[i - 1], pinned[i]);
    if (step >= TRAIL_MIN_STEP_M) m += step;
  }
  return { points: pinned.length >= 2 ? pinned : [], km: Math.round(m / 100) / 10 };
}
