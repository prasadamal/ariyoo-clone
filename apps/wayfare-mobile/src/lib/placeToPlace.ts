/**
 * How far someone travelled when no route was recorded (pure, unit-tested): the shortest way through everywhere their
 * journal says they were, in the order they were there, as the crow flies. Whoever was in Dubai and later in Toronto
 * went at least the distance between them, so this doesn't boast.
 *
 * Where they were comes from the moments (their pinned point, else the place, state or country named), from the
 * journeys' own destinations, and from the home city of their profile, where it all began and ended. A state or a country has no one position: it stands for all its places, and the way goes
 * through the one that keeps it shortest. So India and then Canada is a distance too, never a made-up exact one.
 */
import { onJourneyDays } from './evidence';
import { parseDay } from './format';
import { cleanTrack, haversineM, type LatLng, type TrackPoint } from './geo';
import { getPlace, placesIn, readPlace, tripPlaceName, type Place } from './places';
import { canonicalState, destinationState } from './stateNames';

type Trip = {
  id: string;
  destination: string | null;
  place_key: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status?: string;
  trip_type?: string | null;
  dest_lat?: number | null;
  dest_lng?: number | null;
};
type Entry = {
  trip_id: string;
  recorded_at: string;
  place_name: string | null;
  region?: string | null;
  country_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

/** The home city and country of someone's profile, as they typed them. */
export type Home = { city: string | null | undefined; country: string | null | undefined };

/** One end of a hop: what to call it. */
export type HopEnd = { name: string | null; country: string | null };
export type Hop = { km: number; from: HopEnd; to: HopEnd };
export type PlaceToPlace = {
  km: number;
  /** The longest stretch between two places, one after the other. */
  longestHop: Hop | null;
};

type Stop = HopEnd & { at: number; trip: string; spots: LatLng[] };

/** Under this a move is GPS noise. */
const NOISE_M = 50;
/** A moment this near the journey's destination was at it. */
const THERE_KM = 100;

const point = (latitude: number, longitude: number): LatLng => ({ latitude, longitude });

/** The nearest two spots of two stops, in metres. */
function gapM(a: LatLng[], b: LatLng[]) {
  if (a === b) return 0;
  let least = Infinity;
  for (const p of a) for (const q of b) least = Math.min(least, haversineM(p, q));
  return least;
}

/** The positions a moment may have been written at: none when it doesn't say, or can't be trusted to. */
function spotsOf(e: Entry, trip: Trip | undefined, named: Map<string, LatLng[]>): LatLng[] {
  if (e.latitude != null && e.longitude != null) return [point(e.latitude, e.longitude)];
  // A name alone counts on the journey's own days: a plan written at home ("Toronto!") is not a visit. In a collection
  // ("beaches I love") the order of writing says nothing about the order of going.
  if (!trip || trip.trip_type === 'collection' || !onJourneyDays(e.recorded_at, trip)) return [];
  const read = readPlace(e.place_name);
  // A name typed without a country has to be all of a known place's name, in the country the journey goes to.
  const around = destinationOf(trip)?.countryCode;
  const country = (e.country_code ?? '').toUpperCase() || (read?.whole && (!around || around === read.place.countryCode) ? read.place.countryCode : '');
  if (!country) return [];
  const key = `${country}|${e.region ?? ''}|${e.place_name ?? ''}`;
  const seen = named.get(key);
  if (seen) return seen;
  const spots = spotsNamed(read?.place, country, canonicalState(e.region));
  named.set(key, spots);
  return spots;
}

/** A place's position when it is in that country; else all the places of the state, else of the country. */
function spotsNamed(place: Place | undefined, country: string, state = ''): LatLng[] {
  if (place?.countryCode === country) {
    if (place.lat != null && place.lng != null) return [point(place.lat, place.lng)];
    if (place.area === 'state') state = destinationState(place);
  }
  const inState = state ? placesIn(country, state) : [];
  return inState.length ? inState : placesIn(country);
}

/** The place a journey goes to; one typed before the app knew it is read again. */
const destinationOf = (t: Trip) => getPlace(t.place_key) ?? readPlace(t.destination)?.place;

/** A journey's destination: its position, or all the places of the state or country it is. */
function destinationSpots(t: Trip): { spots: LatLng[]; country: string | null } {
  const d = destinationOf(t);
  const country = d?.countryCode ?? null;
  if (t.dest_lat != null && t.dest_lng != null) return { spots: [point(t.dest_lat, t.dest_lng)], country };
  return { spots: d ? spotsNamed(d, d.countryCode) : [], country };
}

function homeStop(home: Home | undefined): Omit<Stop, 'at'> | null {
  const country = readPlace(home?.country)?.place.countryCode;
  const city = readPlace(home?.city)?.place;
  const code = country ?? city?.countryCode;
  const spots = code ? spotsNamed(city, code, canonicalState(home?.city)) : [];
  return spots.length ? { trip: '', spots, name: 'Home', country: code! } : null;
}

function allStops(trips: Trip[], entries: Entry[], trackPointsByTrip: Record<string, TrackPoint[]>): Stop[] {
  const byId = new Map(trips.map(t => [t.id, t]));
  const named = new Map<string, LatLng[]>();
  const stops: Stop[] = [];
  for (const e of entries) {
    const at = Date.parse(e.recorded_at);
    const spots = Number.isNaN(at) ? [] : spotsOf(e, byId.get(e.trip_id), named);
    if (spots.length) stops.push({ at, trip: e.trip_id, spots, name: e.place_name?.trim() || canonicalState(e.region) || null, country: e.country_code?.toUpperCase() || null });
  }
  for (const [trip, points] of Object.entries(trackPointsByTrip)) {
    const track = cleanTrack(points);
    if (track.length < 2) continue;
    const t = byId.get(trip);
    const end = { trip, name: t ? tripPlaceName(t) : null, country: (t && destinationOf(t)?.countryCode) ?? null };
    for (const p of [track[0], track[track.length - 1]]) stops.push({ ...end, at: Date.parse(p.recorded_at), spots: [point(p.latitude, p.longitude)] });
  }
  stops.sort((a, b) => a.at - b.at);

  const written = new Map<string, number>();
  for (const e of entries) {
    const at = Date.parse(e.recorded_at);
    if (!Number.isNaN(at)) written.set(e.trip_id, Math.min(at, written.get(e.trip_id) ?? at));
  }
  // Without dates a journey was when it was written.
  const startOf = (t: Trip) => parseDay(t.starts_on)?.getTime() ?? written.get(t.id) ?? null;

  // Then the destinations no moment was near (a journey with nothing pinned, or with only the airport at home).
  const dated = trips.filter(t => t.trip_type !== 'collection').sort((a, b) => (startOf(a) ?? 0) - (startOf(b) ?? 0));
  for (const t of dated) {
    const { spots, country } = destinationSpots(t);
    if (!spots.length) continue;
    const own = stops.flatMap((s, i) => (s.trip === t.id ? [i] : []));
    if (own.some(i => (spots.length > 1 && stops[i].country === country) || gapM(stops[i].spots, spots) <= THERE_KM * 1000)) continue;
    const start = startOf(t);
    if (start == null) continue; // no idea when
    // Somewhere on the journey, not known when: where it adds the least to the way.
    let first = stops.findIndex(s => s.at >= start);
    if (first < 0) first = stops.length;
    const last = own.length ? Math.max(first, own[own.length - 1] + 1) : first;
    let best = first;
    let least = Infinity;
    for (let i = first; i <= last; i++) {
      const before = stops[i - 1]?.spots;
      const after = stops[i]?.spots;
      const adds = (before ? gapM(before, spots) : 0) + (after ? gapM(spots, after) : 0) - (before && after ? gapM(before, after) : 0);
      if (adds < least - 1) {
        least = adds;
        best = i;
      }
    }
    stops.splice(best, 0, { at: Math.max(start, stops[best - 1]?.at ?? start), trip: t.id, spots, name: tripPlaceName(t), country });
  }
  return stops;
}

/** The metres of each stretch on the shortest way through the stops: one spot is picked for each. */
function shortestWay(stops: Stop[]): number[] {
  let cost = stops[0].spots.map(() => 0);
  const came: number[][] = [];
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1].spots;
    // Still in the same state or country, as far as anyone knows: no way at all.
    if (from === stops[i].spots) {
      came.push(from.map((_, j) => j));
      continue;
    }
    const before = cost;
    const via: number[] = [];
    cost = stops[i].spots.map(q => {
      let least = Infinity;
      let pick = 0;
      from.forEach((p, j) => {
        const c = before[j] + haversineM(p, q);
        if (c < least) {
          least = c;
          pick = j;
        }
      });
      via.push(pick);
      return least;
    });
    came.push(via);
  }
  let at = cost.indexOf(Math.min(...cost));
  const legs = new Array<number>(stops.length - 1);
  for (let i = stops.length - 1; i > 0; i--) {
    const prev = came[i - 1][at];
    legs[i - 1] = haversineM(stops[i - 1].spots[prev], stops[i].spots[at]);
    at = prev;
  }
  return legs;
}

/**
 * The way through all journeys taken. `routeKmByTrip` is what was recorded: where a route is longer than the way
 * between its journey's places (roads wind), the route counts instead.
 */
export function placeToPlace(input: {
  trips: Trip[];
  entries: Entry[];
  trackPointsByTrip: Record<string, TrackPoint[]>;
  routeKmByTrip: Record<string, number>;
  home?: Home;
  today: string;
}): PlaceToPlace {
  const recorded = Object.values(input.routeKmByTrip).reduce((a, b) => a + b, 0);
  const stops = allStops(input.trips, input.entries, input.trackPointsByTrip);
  // From home to the first place and, once the last journey is over, back again.
  const home = homeStop(input.home);
  const away = (s: Stop) => home != null && gapM(home.spots, s.spots) > THERE_KM * 1000;
  const last = stops[stops.length - 1];
  if (last && away(last)) {
    const its = input.trips.find(t => t.id === last.trip);
    if (its && (its.status === 'completed' || (its.ends_on && its.ends_on.slice(0, 10) < input.today))) stops.push({ ...home!, at: last.at });
  }
  if (stops.length && away(stops[0])) stops.unshift({ ...home!, at: stops[0].at });
  if (stops.length < 2) return { km: recorded, longestHop: null };
  const legs = shortestWay(stops).map(m => (m < NOISE_M ? 0 : m / 1000));
  let km = 0;
  let longest = 0;
  legs.forEach((leg, i) => {
    km += leg;
    if (leg > legs[longest]) longest = i;
  });
  for (const [trip, routeKm] of Object.entries(input.routeKmByTrip)) {
    const own = stops.flatMap((s, i) => (s.trip === trip ? [i] : []));
    const between = own.length ? legs.slice(own[0], own[own.length - 1]).reduce((a, b) => a + b, 0) : 0;
    km += Math.max(0, routeKm - between);
  }
  const end = ({ name, country }: Stop): HopEnd => ({ name, country });
  return { km, longestHop: legs[longest] > 0 ? { km: legs[longest], from: end(stops[longest]), to: end(stops[longest + 1]) } : null };
}
