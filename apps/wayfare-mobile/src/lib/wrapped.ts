/** "Year in travel" summary (pure, unit-tested). */
import { tripPlaceName } from './places';
import { computeTravelStats, stateWord, type StatsInput, type TravelStats } from './travelStats';
import { formatKm, parseDay, toDayString } from './format';

export type Persona = { title: string; blurb: string; icon: string };

export type WrappedSummary = {
  year: number;
  stats: TravelStats;
  topMood: string | null;
  topPlace: string | null;
  busiestMonth: string | null;
  destinations: string[];
  spendByCurrency: Record<string, number>;
  persona: Persona;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function mostCommon(values: (string | null | undefined)[]) {
  const counts = new Map<string, number>();
  for (const v of values) {
    const k = v?.trim();
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best: string | null = null;
  let n = 0;
  for (const [k, c] of counts) {
    if (c > n) {
      best = k;
      n = c;
    }
  }
  return best;
}

export function personaFor(s: TravelStats): Persona {
  if (s.trips === 0) return { title: 'The Dreamer', blurb: 'This year was for planning. Next year, the trail.', icon: 'star-shooting-outline' };
  if (s.highestPointM >= 4000) return { title: 'The Summit Seeker', blurb: 'Thin air and big views — you went high.', icon: 'image-filter-hdr' };
  if (s.km >= 200) return { title: 'The Long-Haul Wanderer', blurb: 'Kilometres stacked up behind you.', icon: 'routes' };
  if (s.destinations >= 4) return { title: 'The Explorer', blurb: 'New places, new stories, again and again.', icon: 'compass-rose' };
  if (s.entries >= 40) return { title: 'The Storyteller', blurb: 'You wrote it all down, so you will never forget.', icon: 'feather' };
  if (s.photos >= 80) return { title: 'The Light Chaser', blurb: 'Your camera roll is a travelogue.', icon: 'camera-iris' };
  return { title: 'The Weekend Wanderer', blurb: 'Small escapes, big memories.', icon: 'tent' };
}

function inYear(iso: string | null | undefined, year: number) {
  if (!iso) return false;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? parseDay(iso) : new Date(iso);
  return !!d && d.getFullYear() === year;
}

export type DatedMedia = { at: string; audio: boolean };

export function buildWrapped(
  year: number,
  input: StatsInput,
  media: DatedMedia[] = [],
  today: string = toDayString(new Date()) // the local day
): WrappedSummary {
  const until = today < `${year}-12-31` ? today : `${year}-12-31`;
  const entries = input.entries.filter(e => inYear(e.recorded_at, year));
  const tripIds = new Set(entries.map(e => e.trip_id));
  // A journey you haven't set off on yet isn't part of the year you travelled.
  const started = (t: { starts_on?: string | null }) => !t.starts_on || t.starts_on.slice(0, 10) <= until;
  // A moment written ahead of a journey (packing, plans) doesn't make it a journey of this year.
  const trips = input.trips.filter(
    t => started(t) && (tripIds.has(t.id) || inYear(t.starts_on, year) || inYear(t.ends_on, year))
  );
  const tripIdSet = new Set(trips.map(t => t.id));
  const trackPointsByTrip: StatsInput['trackPointsByTrip'] = {};
  for (const [tripId, points] of Object.entries(input.trackPointsByTrip)) {
    const pts = points.filter(p => inYear(p.recorded_at, year));
    if (pts.length) trackPointsByTrip[tripId] = pts;
  }
  const expenses = (input.expenses ?? []).filter(
    e => tripIdSet.has(e.trip_id) && (!e.spent_on || inYear(e.spent_on, year))
  );
  const yearMedia = media.filter(m => inYear(m.at, year));
  const stats = computeTravelStats(
    {
    trips,
    entries,
    expenses,
    trackPointsByTrip,
    photos: yearMedia.filter(m => !m.audio).length,
    voiceNotes: yearMedia.filter(m => m.audio).length,
    home: input.home,
    },
    until,
    `${year}-01-01`
  );

  const monthCounts = new Array(12).fill(0);
  for (const e of entries) monthCounts[new Date(e.recorded_at).getMonth()]++;
  const busiest = monthCounts.some(c => c > 0) ? MONTHS[monthCounts.indexOf(Math.max(...monthCounts))] : null;

  const spendByCurrency: Record<string, number> = {};
  for (const e of expenses) spendByCurrency[e.currency] = (spendByCurrency[e.currency] ?? 0) + e.amount;

  const destinations = Array.from(
    new Set(trips.map(tripPlaceName).filter((x): x is string => !!x))
  );

  return {
    year,
    stats,
    topMood: mostCommon(entries.map(e => e.mood)),
    topPlace: mostCommon(entries.map(e => e.place_name)),
    busiestMonth: busiest,
    destinations,
    spendByCurrency,
    persona: personaFor(stats),
  };
}

export type YearStat = { value: string; label: string; note?: string };

/** Once around the Earth, along the equator. */
const EARTH_KM = 40_075;

/**
 * What the year card shows: four big numbers, then up to six small tiles. Nothing that would read as zero ("0 km") or as
 * nothing ("—"): what isn't known makes room for something that is. And nothing is shown twice.
 */
export function yearCard(w: WrappedSummary, flag: (code: string) => string): { big: YearStat[]; tiles: YearStat[] } {
  const s = w.stats;
  const n = (value: number, one: string, many: string): YearStat => ({ value: value.toLocaleString('en-IN'), label: value === 1 ? one : many });
  const km = s.kmTravelled >= 1;
  const days = s.daysAway >= 1;
  const photos = s.photos >= 1;
  const best: (YearStat | false)[] = [
    s.trips > 0 && n(s.trips, 'journey', 'journeys'),
    km && { value: formatKm(s.kmTravelled), label: 'travelled' },
    days && n(s.daysAway, 'day away', 'days away'),
    s.highestPointM >= 100 && { value: `${s.highestPointM.toLocaleString('en-IN')} m`, label: 'highest point' },
    s.entries > 0 && n(s.entries, 'moment written', 'moments written'),
    photos && n(s.photos, 'photo', 'photos'),
    s.voiceNotes > 0 && n(s.voiceNotes, 'voice note', 'voice notes'),
  ];
  const known = best.filter((b): b is YearStat => !!b);
  const big = known.slice(0, 4);

  const tiles: YearStat[] = [];
  const hop = s.longestHop;
  // With one stretch only, it is the number above.
  if (hop && hop.km >= 50 && hop.km < s.kmTravelled * 0.95) {
    const abroad = hop.from.country && hop.to.country && hop.from.country !== hop.to.country;
    const ends = abroad ? [flag(hop.from.country!), flag(hop.to.country!)] : [hop.from.name, hop.to.name];
    tiles.push({ label: 'Longest hop', value: formatKm(hop.km), note: ends[0] && ends[1] && ends[0] !== ends[1] ? ends.join(' → ') : undefined });
  }
  const round = s.kmTravelled / EARTH_KM;
  if (round >= 1) tiles.push({ label: 'Around the Earth', value: `${round.toFixed(1)} times` });
  else if (round >= 0.05) tiles.push({ label: 'Around the Earth', value: `${Math.round(round * 100)}% of the way` });
  // What the big numbers had no room for.
  for (const left of known.slice(4)) tiles.push({ label: left.label.replace(/^./, c => c.toUpperCase()), value: left.value });
  if (s.longestTripDays >= 2 && s.longestTripDays !== s.daysAway) tiles.push({ label: 'Longest trip', value: `${s.longestTripDays} days` });
  if (w.busiestMonth) tiles.push({ label: 'Busiest month', value: w.busiestMonth });
  if (w.topMood) tiles.push({ label: 'Mood of the year', value: w.topMood });
  if (s.longestStreakDays >= 2) tiles.push({ label: 'Writing streak', value: `${s.longestStreakDays} days` });
  if (s.elevationGainM >= 100) tiles.push({ label: 'Climbed', value: `${s.elevationGainM.toLocaleString('en-IN')} m` });
  if (s.earlyBirdEntries >= 2) tiles.push({ label: 'Up before sunrise', value: `${s.earlyBirdEntries} times` });
  return { big, tiles: tiles.slice(0, 6) }; // a lone last tile stretches to the full width
}

/** The year in one line, for when the picture can't be shared. */
export function yearInWords(w: WrappedSummary): string {
  const s = w.stats;
  const countries = s.countryCodes.length;
  return [
    s.trips > 0 && `${s.trips} ${s.trips === 1 ? 'journey' : 'journeys'}`,
    s.kmTravelled >= 1 && `${formatKm(s.kmTravelled)} travelled`,
    countries >= 2 && `${countries} countries`,
    w.persona.title,
  ].filter(Boolean).join(' · ');
}

/**
 * "Where you went" on the year card, as a statement: the countries if you crossed a border,
 * otherwise the states, otherwise the destinations. Every one is shown (no "+N").
 */
export type WhereYouWent = { count: number; noun: string; items: { flag?: string; name: string; verified?: boolean }[]; verified: number };
export function whereYouWent(
  w: Pick<WrappedSummary, 'stats' | 'destinations'>,
  names: { flag: (code: string) => string; country: (code: string) => string }
): WhereYouWent | null {
  const s = w.stats;
  if (s.countryCodes.length >= 2) {
    const items = s.countryCodes.map(c => ({ flag: names.flag(c), name: names.country(c), verified: s.verifiedCountryCodes.includes(c) }));
    return { count: s.countryCodes.length, noun: 'countries', items, verified: items.filter(i => i.verified).length };
  }
  if (s.states.length >= 1) {
    const code = s.countryCodes[0] ?? '';
    const noun = s.states.length === 1 ? stateWord(code, 1) : stateWord(code, 2);
    const items = s.states.map(name => ({ name, verified: s.verifiedStates.includes(name) }));
    return { count: s.states.length, noun, items, verified: items.filter(i => i.verified).length };
  }
  if (w.destinations.length) {
    return { count: w.destinations.length, noun: w.destinations.length === 1 ? 'place' : 'places', items: w.destinations.map(name => ({ name })), verified: 0 };
  }
  return null;
}
