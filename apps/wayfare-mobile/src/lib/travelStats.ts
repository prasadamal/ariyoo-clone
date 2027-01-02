import { canonicalState, destinationState, stateKey } from './stateNames';
import { travelEvidence } from './evidence';
/** Aggregates the on-device journal into traveller stats (pure: feed it rows, get numbers). */
import { getPlace, tripPlaceName } from './places';
import { elevationStats, haversineM, saneAltitude, trackDistanceKm, type TrackPoint } from './geo';
import { dayCount, parseDay, toDayString } from './format';
import { placeToPlace, type Home, type Hop } from './placeToPlace';

export type StatsTrip = {
  id: string;
  title: string;
  destination: string | null;
  place_key: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  trip_type?: string | null;
  dest_lat?: number | null;
  dest_lng?: number | null;
};

export type StatsEntry = {
  trip_id: string;
  recorded_at: string;
  mood: string | null;
  place_name: string | null;
  weather: string | null;
  region?: string | null;
  country_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  altitude_m?: number | null;
};

export type StatsExpense = { trip_id: string; amount: number; currency: string; spent_on: string | null };

export type StatsInput = {
  trips: StatsTrip[];
  entries: StatsEntry[];
  expenses?: StatsExpense[];
  trackPointsByTrip: Record<string, TrackPoint[]>;
  photos: number;
  voiceNotes: number;
  /** From the profile, when signed in: the way to the first place and back starts there. */
  home?: Home;
};

export type TravelStats = {
  trips: number;
  completedTrips: number;
  entries: number;
  photos: number;
  voiceNotes: number;
  km: number;
  /** Distance travelled, also with no route recorded: from place to place, as the crow flies (see placeToPlace.ts). */
  kmTravelled: number;
  /** The longest stretch between two places, one after the other. */
  longestHop: Hop | null;
  /** The highest point of the recorded routes. */
  maxAltitudeM: number;
  /** The highest point of the routes or, without one, the highest moment pinned; 0 when neither knows. */
  highestPointM: number;
  elevationGainM: number;
  destinations: number;
  countries: number;
  /** ISO codes of countries visited (catalog destinations and places looked up for moments), sorted. */
  countryCodes: string[];
  /** States / provinces visited, as "Kerala" (or "Kerala, IN" style keys collapsed to the name), sorted. */
  states: string[];
  /** States visited, grouped by country code (sorted); "" holds states whose country isn't known. */
  statesByCountry: Record<string, string[]>;
  /** Named places you went (a moment's place, a journey's destination), per "COUNTRY|State" key, sorted ("COUNTRY|" without a state). */
  placesByRegion: Record<string, string[]>;
  longestTripDays: number;
  /** Days spent on journeys, each day once. */
  daysAway: number;
  longestStreakDays: number;
  /** Journeys with GPS proof (see evidence.ts). */
  verifiedTrips: number;
  /** Of `countryCodes` and `states`, the ones the phone's GPS saw. */
  verifiedCountryCodes: string[];
  verifiedStates: string[];
  earlyBirdEntries: number;
  nightOwlEntries: number;
  snowEntries: number;
  rainEntries: number;
};

export function longestStreak(isoTimes: string[]) {
  const days = Array.from(new Set(isoTimes.map(t => toDayString(new Date(t))))).sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const day of days) {
    const d = parseDay(day)!;
    run = prev && Math.round((d.getTime() - prev.getTime()) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/**
 * Days from a journey's start to its end or, while it has no end date, to the last thing written in it
 * (one still going used to count as 1 day). 0 without a start date.
 */
export function daysSoFar(startsOn: string | null, endsOn: string | null, lastWritten: Date | string | null | undefined) {
  return dayCount(startsOn, endsOn ?? (lastWritten ? toDayString(new Date(lastWritten)) : null));
}

export function tripDays(trip: StatsTrip, entries: StatsEntry[]) {
  const written = entries
    .filter(e => e.trip_id === trip.id)
    .map(e => new Date(e.recorded_at))
    .sort((a, b) => a.getTime() - b.getTime());
  return daysSoFar(trip.starts_on, trip.ends_on, written[written.length - 1]) || new Set(written.map(d => toDayString(d))).size;
}

/** The days spent on these journeys, up to `today` and from `since` on; a day on two journeys counts once. */
export function daysAway(trips: StatsTrip[], entries: StatsEntry[], today: string, since = '') {
  const days = new Set<string>();
  const byTrip = new Map<string, string[]>();
  for (const e of entries) {
    const day = toDayString(new Date(e.recorded_at));
    const its = byTrip.get(e.trip_id);
    if (its) its.push(day);
    else byTrip.set(e.trip_id, [day]);
  }
  for (const t of trips) {
    // A collection ("beaches I love") has no days of its own.
    if (t.trip_type === 'collection') continue;
    const written = (byTrip.get(t.id) ?? []).sort();
    const start = parseDay(t.starts_on);
    if (!start) {
      for (const day of written) if (day >= since && day <= today) days.add(day);
      continue;
    }
    const end = (t.ends_on ?? written[written.length - 1] ?? t.starts_on!).slice(0, 10);
    const day = new Date(Math.max(start.getTime(), parseDay(since)?.getTime() ?? 0));
    for (; toDayString(day) <= end && toDayString(day) <= today; day.setDate(day.getDate() + 1)) days.add(toDayString(day));
    // No end yet, or a wrong one: the day it began was one.
    if (end < t.starts_on!.slice(0, 10) && t.starts_on!.slice(0, 10) >= since) days.add(t.starts_on!.slice(0, 10));
  }
  return days.size;
}

/**
 * A journey you've actually set off on: a route recorded on it, its start date has come, or it has no
 * dates but you wrote in it. A planned journey doesn't put its destination (or the places of
 * its pre-trip notes) in places visited, or count as a journey taken.
 */
export function journeyTaken(
  t: StatsTrip,
  entries: StatsEntry[],
  today = toDayString(new Date()),
  trackPointsByTrip: Record<string, TrackPoint[]> = {}
) {
  const recorded = (trackPointsByTrip[t.id] ?? []).filter(p => toDayString(new Date(p.recorded_at)) <= today);
  if (recorded.length >= 2) return true;
  if (t.starts_on) return t.starts_on.slice(0, 10) <= today;
  return entries.some(e => e.trip_id === t.id);
}

export function computeTravelStats(input: StatsInput, today = toDayString(new Date()), since = ''): TravelStats {
  const trips = input.trips.filter(t => journeyTaken(t, input.entries, today, input.trackPointsByTrip));
  const takenIds = new Set(trips.map(t => t.id));
  const listedIds = new Set(input.trips.map(t => t.id));
  // Places, proof and distance come from journeys taken (not a planned journey's pre-trip notes).
  // Moments outside the journeys listed (the everyday journal) count as before.
  const takenEntries = input.entries.filter(e => takenIds.has(e.trip_id) || !listedIds.has(e.trip_id));
  let km = 0;
  let maxAlt = 0;
  let gain = 0;
  const routeKmByTrip: Record<string, number> = {};
  const takenTracks: Record<string, TrackPoint[]> = {};
  for (const [tripId, points] of Object.entries(input.trackPointsByTrip)) {
    if (points.length < 2 || (listedIds.has(tripId) && !takenIds.has(tripId))) continue;
    const tripKm = trackDistanceKm(points);
    routeKmByTrip[tripId] = tripKm;
    takenTracks[tripId] = points;
    km += tripKm;
    const elev = elevationStats(points);
    gain += elev.gainM;
    if (elev.maxM != null) maxAlt = Math.max(maxAlt, elev.maxM);
  }
  const placeKeys = new Set<string>();
  const countries = new Set<string>();
  // Keyed by lower case so "goa" and "Goa" are one; the first spelling seen is shown.
  const stateNames = new Map<string, string>();
  const states = { add: (n: string) => { if (n && !stateNames.has(n.toLowerCase())) stateNames.set(n.toLowerCase(), n); } };
  const byCountry = new Map<string, Set<string>>();
  const addState = (country: string, state: string) => {
    if (!state) return;
    if (!byCountry.has(country)) byCountry.set(country, new Set());
    byCountry.get(country)!.add(stateNames.get(state.toLowerCase()) ?? state);
  };
  // Places under their state; the same place spelled with different case counts once.
  const places = new Map<string, Map<string, string>>();
  const addPlace = (country: string, state: string, place: string | null | undefined) => {
    const name = place?.trim();
    // "Goa" inside Goa or "Ladakh" inside Ladakh adds nothing: the state already says it.
    // Without a state (Paris, Bali picked from the list) it stands under the country itself.
    if (!name || !(state || country) || name.toLowerCase() === state.toLowerCase()) return;
    const key = `${country}|${stateNames.get(state.toLowerCase()) ?? state}`;
    if (!places.has(key)) places.set(key, new Map());
    const m = places.get(key)!;
    if (!m.has(name.toLowerCase())) m.set(name.toLowerCase(), name);
  };
  for (const t of trips) {
    const d = getPlace(t.place_key);
    const name = tripPlaceName(t);
    // A listed destination and the same name typed in are one place.
    const key = (name ?? '').trim().toLowerCase() || null;
    if (key) placeKeys.add(key);
    if (d) {
      countries.add(d.countryCode);
      const region = destinationState(d);
      if (region) states.add(region);
      addState(d.countryCode, region);
      if (d.area !== 'country') addPlace(d.countryCode, region, name);
    }
  }
  for (const e of takenEntries) {
    if (e.country_code) countries.add(e.country_code.toUpperCase());
    const region = canonicalState(e.region);
    if (region) {
      states.add(region);
      addState(e.country_code ? e.country_code.toUpperCase() : '', region);
      addPlace(e.country_code ? e.country_code.toUpperCase() : '', region, e.place_name);
    }
  }
  // Path between a journey's located moments, in time order (jumps under 50 m are GPS noise).
  const momentKmByTrip: Record<string, number> = {};
  const located = takenEntries
    .filter(e => e.latitude != null && e.longitude != null)
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const lastByTrip: Record<string, { latitude: number; longitude: number }> = {};
  for (const e of located) {
    const here = { latitude: e.latitude as number, longitude: e.longitude as number };
    const prev = lastByTrip[e.trip_id];
    if (prev) {
      const m = haversineM(prev, here);
      if (m >= 50) momentKmByTrip[e.trip_id] = (momentKmByTrip[e.trip_id] ?? 0) + m / 1000;
    }
    lastByTrip[e.trip_id] = here;
  }
  let kmTravelled = 0;
  for (const tripId of new Set([...Object.keys(routeKmByTrip), ...Object.keys(momentKmByTrip)])) {
    kmTravelled += Math.max(routeKmByTrip[tripId] ?? 0, momentKmByTrip[tripId] ?? 0);
  }

  // What that leaves out: journeys with nothing pinned, and the way from one journey's place to the next.
  const wholeWay = placeToPlace({ trips, entries: takenEntries, trackPointsByTrip: takenTracks, routeKmByTrip, home: input.home, today });

  const evidence = travelEvidence({ trips, entries: takenEntries, trackPointsByTrip: input.trackPointsByTrip });

  let early = 0;
  let night = 0;
  let snow = 0;
  let rain = 0;
  for (const e of input.entries) {
    const h = new Date(e.recorded_at).getHours();
    if (h >= 4 && h < 6) early++;
    if (h >= 23 || h < 3) night++;
    const w = (e.weather ?? '').toLowerCase();
    if (w.includes('snow')) snow++;
    if (w.includes('rain') || w.includes('drizzle') || w.includes('shower')) rain++;
  }
  return {
    trips: trips.length,
    completedTrips: trips.filter(t => t.status === 'completed').length,
    entries: input.entries.length,
    photos: input.photos,
    voiceNotes: input.voiceNotes,
    km: Math.round(km * 10) / 10,
    kmTravelled: Math.round(Math.max(kmTravelled, wholeWay.km) * 10) / 10,
    longestHop: wholeWay.longestHop,
    maxAltitudeM: Math.round(maxAlt),
    highestPointM: Math.round(maxAlt || takenEntries.reduce((m, e) => (e.altitude_m != null && saneAltitude(e.altitude_m) ? Math.max(m, e.altitude_m) : m), 0)),
    elevationGainM: Math.round(gain),
    destinations: placeKeys.size,
    countries: countries.size,
    countryCodes: [...countries].sort(),
    states: [...stateNames.values()].sort((a, b) => a.localeCompare(b)),
    statesByCountry: Object.fromEntries(
      [...byCountry].map(([c, set]) => [c, [...set].sort((a, b) => a.localeCompare(b))])
    ),
    placesByRegion: Object.fromEntries(
      [...places].map(([k, m]) => [k, [...m.values()].sort((a, b) => a.localeCompare(b))])
    ),
    longestTripDays: trips.reduce((m, t) => Math.max(m, tripDays(t, input.entries)), 0),
    daysAway: daysAway(trips, input.entries, today, since),
    longestStreakDays: longestStreak(input.entries.map(e => e.recorded_at)),
    verifiedTrips: evidence.trips.size,
    verifiedCountryCodes: [...countries].filter(c => evidence.countries.has(c)).sort(),
    verifiedStates: [...stateNames.values()].filter(n => evidence.states.has(stateKey(n))).sort((a, b) => a.localeCompare(b)),
    earlyBirdEntries: early,
    nightOwlEntries: night,
    snowEntries: snow,
    rainEntries: rain,
  };
}

/** Money spent in a calendar year (by the day it was spent), per currency. */
export function spendInYear(expenses: StatsExpense[], year: number) {
  const out: { amount: number; currency: string }[] = [];
  for (const e of expenses) {
    const day = e.spent_on || '';
    if (day.slice(0, 4) === String(year) && e.amount > 0) out.push({ amount: e.amount, currency: e.currency });
  }
  return out;
}

/** A flag emoji for an ISO country code ("IN" → 🇮🇳). */
export function flagEmoji(code: string) {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)) : '🏳️';
}

/** A readable country name, from the device's language data when available. */
export function countryName(code: string) {
  try {
    const names = new (Intl as any).DisplayNames(['en'], { type: 'region' });
    return names.of(code) || code;
  } catch {
    return code;
  }
}

/** What a country calls its first-level areas, so "6 states" in India and "3 provinces" in Sri Lanka. */
const STATE_WORD: Record<string, string> = {
  IN: 'state', US: 'state', AU: 'state', MY: 'state', MX: 'state', BR: 'state', DE: 'state', NG: 'state', AT: 'state',
  CA: 'province', LK: 'province', TH: 'province', VN: 'province', ID: 'province', NP: 'province', CN: 'province',
  PH: 'province', KH: 'province', LA: 'province', ZA: 'province', AR: 'province', IT: 'region', ES: 'region', FR: 'region',
  JP: 'prefecture', GB: 'nation', AE: 'emirate', CH: 'canton', KR: 'province', TR: 'province', PK: 'province',
};
export function stateWord(code: string, n: number) {
  const w = STATE_WORD[code.toUpperCase()] ?? 'region';
  return n === 1 ? w : `${w}s`;
}

/** Places you went in one country: its states (with the places in each), those with no state known, and how many in all. */
export function countryPlaces(stats: Pick<TravelStats, 'statesByCountry' | 'placesByRegion'>, code: string) {
  const states = (stats.statesByCountry[code] ?? []).map(name => ({ name, places: stats.placesByRegion[`${code}|${name}`] ?? [] }));
  const inStates = new Set(states.flatMap(s => [s.name, ...s.places]).map(n => n.toLowerCase()));
  const elsewhere = (code && stats.placesByRegion[`${code}|`] || []).filter(p => !inStates.has(p.toLowerCase()));
  return { states, elsewhere, placeCount: states.reduce((n, s) => n + s.places.length, elsewhere.length) };
}

/** "6 states · 24 places" (whichever parts there are). */
export function countrySummary(code: string, stateCount: number, placeCount: number) {
  const parts: string[] = [];
  if (stateCount) parts.push(`${stateCount} ${stateWord(code || 'XX', stateCount)}`);
  if (placeCount) parts.push(`${placeCount} ${placeCount === 1 ? 'place' : 'places'}`);
  return parts.join(' · ') || 'Visited';
}
