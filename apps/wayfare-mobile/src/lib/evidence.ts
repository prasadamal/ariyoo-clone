/**
 * What Wayfare can vouch for (pure, unit-tested). Everything you add counts in your journal, your
 * places and your year, including journeys added months later from memory. A check mark is only
 * for what the phone's own GPS saw at the time:
 *  - a moment pinned with a fresh, accurate reading (not a fake-location app), or
 *  - a recorded route (fake-location readings are never recorded).
 * A journey to a listed destination is verified only when that GPS was near the destination, so a
 * Munnar trip can't be passed off as Everest. A state or country is verified when a verified moment
 * was written there, or a verified journey went there.
 */
import { getDestination } from '../content/destinations';
import { getPlace } from './places';
import { cleanTrack, haversineM, type LatLng, type TrackPoint } from './geo';
import { isVerifiedPlace } from './fixTrust';
import { destinationState, stateKey } from './stateNames';
import { toDayString } from './format';

/** How near a listed destination's centre the GPS must have been (big areas like Ladakh: see below). */
export const NEAR_DESTINATION_KM = 100;

type Trip = { id: string; place_key: string | null; starts_on?: string | null; ends_on?: string | null };
type Entry = {
  trip_id: string;
  recorded_at?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  region?: string | null;
  country_code?: string | null;
};

export type Evidence = {
  /** Journeys with GPS proof (at the destination, when it's a listed one). */
  trips: Set<string>;
  /** stateKey()s of verified states. */
  states: Set<string>;
  /** ISO codes of verified countries. */
  countries: Set<string>;
};

export function travelEvidence(input: { trips: Trip[]; entries: Entry[]; trackPointsByTrip: Record<string, TrackPoint[]> }): Evidence {
  const out: Evidence = { trips: new Set(), states: new Set(), countries: new Set() };
  const gpsMoments = input.entries.filter(isVerifiedPlace);
  for (const e of gpsMoments) {
    if (e.region) out.states.add(stateKey(e.region));
    if (e.country_code) out.countries.add(e.country_code.toUpperCase());
  }
  for (const t of input.trips) {
    // Only moments from the journey's own days vouch for it (a packing note pinned at home doesn't).
    const moments = gpsMoments.filter(e => e.trip_id === t.id && onJourneyDays(e.recorded_at, t));
    const route = cleanTrack(input.trackPointsByTrip[t.id] ?? []);
    const points: LatLng[] = [...moments.map(e => ({ latitude: e.latitude as number, longitude: e.longitude as number })), ...route];
    if (!points.length) continue;
    const d = getPlace(t.place_key);
    // Without a guide (a place of the world list, or one typed in) the journey was recorded live, wherever it
    // went; a typed place proves the places its pinned moments were written in, a listed one also itself.
    if (!getDestination(t.place_key) && (moments.length || route.length >= 2)) out.trips.add(t.id);
    if (!d) continue;
    const state = destinationState(d);
    const near = d.lat != null && d.lng != null && points.some(p => haversineM(p, { latitude: d.lat!, longitude: d.lng! }) <= NEAR_DESTINATION_KM * 1000);
    // Big areas (Ladakh, Bhutan): a pinned moment named in the destination's state, or its country
    // when the destination covers several states, counts too.
    const inArea = moments.some(e =>
      (e.country_code ?? '').toUpperCase() === d.countryCode && (state ? stateKey(e.region) === stateKey(state) : true)
    );
    if (near || inArea) {
      out.trips.add(t.id);
      out.countries.add(d.countryCode);
      if (state) out.states.add(stateKey(state));
    }
  }
  return out;
}

/** Whether a moment falls on the journey's dates (any time, for a journey without dates or a moment without a time). */
export function onJourneyDays(recordedAt: string | null | undefined, t: { starts_on?: string | null; ends_on?: string | null }): boolean {
  if (!recordedAt) return true;
  const day = toDayString(new Date(recordedAt));
  if (t.starts_on && day < t.starts_on.slice(0, 10)) return false;
  if (t.ends_on && day > t.ends_on.slice(0, 10)) return false;
  return true;
}
