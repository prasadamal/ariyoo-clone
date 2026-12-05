/**
 * "Journey wrapped": the story of one journey that was tracked with the app, told on one card in a
 * few big numbers (distance, days, moments, climb, places), like the year in travel but for a single
 * trip. Pure, unit-tested; app/trip/wrapped/[id].tsx draws it.
 */
import { cleanTrack, elevationStats, haversineM, MAX_SPEED_KMH, trackDistanceKm, type TrackPoint } from './geo';
import { formatKm, toDayString } from './format';

export type WrappedMomentInput = { recorded_at: string; place_name: string | null; mood: string | null };

export type JourneyWrapped = {
  days: number;
  km: number;
  gainM: number;
  maxAltitudeM: number | null;
  /** Hours spent moving while the route was recording (gaps of over 10 minutes don't count). */
  movingHours: number;
  /** The day with the most distance: its number in the journey, and how far. */
  longestDay: { day: number; km: number } | null;
  /** The day with the most moments written. */
  busiestDay: { day: number; moments: number } | null;
  moments: number;
  photos: number;
  voiceNotes: number;
  /** Places named on moments, in the order first visited (at most 8), and how many in all. */
  places: string[];
  placeCount: number;
  topMood: string | null;
  persona: { title: string; blurb: string; icon: string };
  /** The cleaned route, for drawing its shape. */
  route: TrackPoint[];
};

/** Tracked = a route was recorded: at least two good points and some real distance. */
export function isTrackedJourney(p: { gpsPoints: number; distanceKm: number }): boolean {
  return p.gpsPoints >= 2 && p.distanceKm >= 0.1;
}

const GAP_MS = 10 * 60 * 1000;

/** Day 1 is the journey's first day (its start date, or the first day anything was recorded). */
function dayNumber(day: string, first: string): number {
  const a = Date.parse(`${first}T00:00:00Z`);
  const b = Date.parse(`${day}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000) + 1;
}

export function personaFor(w: Pick<JourneyWrapped, 'km' | 'maxAltitudeM' | 'gainM' | 'photos' | 'moments' | 'days'>): JourneyWrapped['persona'] {
  if ((w.maxAltitudeM ?? 0) >= 3000) return { title: 'High-altitude wanderer', blurb: 'Thin air, big views.', icon: 'image-filter-hdr' };
  if (w.gainM >= 1500) return { title: 'Hill climber', blurb: 'Every climb was worth it.', icon: 'terrain' };
  if (w.km >= 500) return { title: 'Road warrior', blurb: 'The road kept calling.', icon: 'road-variant' };
  if (w.photos >= 40) return { title: 'Shutterbug', blurb: 'No view went unsaved.', icon: 'camera-outline' };
  if (w.moments >= 15) return { title: 'Storyteller', blurb: 'You wrote it all down.', icon: 'notebook-outline' };
  if (w.km < 20 && w.days >= 2) return { title: 'Slow traveller', blurb: 'Fewer miles, more moments.', icon: 'walk' };
  return { title: 'Explorer', blurb: 'Out there, finding your way.', icon: 'compass-outline' };
}

export function buildJourneyWrapped(input: {
  trip: { starts_on: string | null; ends_on: string | null };
  moments: WrappedMomentInput[];
  points: TrackPoint[];
  photos: number;
  voiceNotes: number;
}): JourneyWrapped {
  const route = cleanTrack([...input.points].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)));
  const km = trackDistanceKm(route);
  const elev = elevationStats(route);

  // Day 1: the start date, else the earliest thing recorded.
  const recordedDays = [...route.map(p => p.recorded_at), ...input.moments.map(m => m.recorded_at)].map(t => toDayString(new Date(t))).sort();
  const first = input.trip.starts_on ?? recordedDays[0] ?? toDayString(new Date());
  const last = input.trip.ends_on ?? recordedDays[recordedDays.length - 1] ?? first;
  const days = Math.max(1, dayNumber(last < first ? first : last, first));

  // Distance per day and time on the move.
  const kmByDay = new Map<string, number>();
  let movingMs = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const gap = Date.parse(b.recorded_at) - Date.parse(a.recorded_at);
    if (gap <= 0) continue;
    const m = haversineM(a, b);
    // A flight or a GPS jump isn't distance travelled (the same rule as the journey's total).
    if ((m / (gap / 1000)) * 3.6 > MAX_SPEED_KMH) continue;
    if (gap <= GAP_MS) movingMs += gap;
    const day = toDayString(new Date(b.recorded_at));
    kmByDay.set(day, (kmByDay.get(day) ?? 0) + m / 1000);
  }
  let longestDay: JourneyWrapped['longestDay'] = null;
  for (const [day, dkm] of kmByDay) if (dkm >= 0.1 && (!longestDay || dkm > longestDay.km)) longestDay = { day: dayNumber(day, first), km: dkm };

  const momentsByDay = new Map<string, number>();
  for (const m of input.moments) {
    const day = toDayString(new Date(m.recorded_at));
    momentsByDay.set(day, (momentsByDay.get(day) ?? 0) + 1);
  }
  let busiestDay: JourneyWrapped['busiestDay'] = null;
  for (const [day, n] of momentsByDay) if (n >= 2 && (!busiestDay || n > busiestDay.moments)) busiestDay = { day: dayNumber(day, first), moments: n };

  // Places in the order first visited, the same place named twice counted once.
  const ordered = [...input.moments].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const seen = new Map<string, string>();
  for (const m of ordered) {
    const name = m.place_name?.trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  const allPlaces = [...seen.values()];

  const moodCount = new Map<string, number>();
  for (const m of input.moments) if (m.mood) moodCount.set(m.mood, (moodCount.get(m.mood) ?? 0) + 1);
  const topMood = [...moodCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const base = {
    days,
    km,
    gainM: Math.round(elev.gainM),
    maxAltitudeM: elev.maxM == null ? null : Math.round(elev.maxM),
    movingHours: Math.round((movingMs / 3_600_000) * 10) / 10,
    longestDay,
    busiestDay,
    moments: input.moments.length,
    photos: input.photos,
    voiceNotes: input.voiceNotes,
    places: allPlaces.slice(0, 8),
    placeCount: allPlaces.length,
    topMood,
    route,
  };
  return { ...base, persona: personaFor(base) };
}

/** A number and what it is; `note` is a small line under it (which day). */
export type WrappedStat = { value: string; label: string; note?: string };

/**
 * What the card shows: four big numbers, then up to four small tiles with the journey's character.
 * Nothing is shown twice, and nothing that would read as zero (no "0 min on the move").
 */
export function wrappedHighlights(w: JourneyWrapped): { big: WrappedStat[]; tiles: WrappedStat[] } {
  const highest = w.maxAltitudeM != null && w.maxAltitudeM >= 100;
  const big: WrappedStat[] = [
    { value: formatKm(w.km), label: 'on the recorded route' },
    { value: String(w.days), label: w.days === 1 ? 'day' : 'days' },
    { value: String(w.moments), label: w.moments === 1 ? 'moment written' : 'moments written' },
    highest ? { value: `${w.maxAltitudeM!.toLocaleString('en-IN')} m`, label: 'highest point' } : { value: String(w.photos), label: w.photos === 1 ? 'photo' : 'photos' },
  ];
  const tiles: WrappedStat[] = [];
  if (w.longestDay) tiles.push({ label: 'Longest day', value: formatKm(w.longestDay.km), note: `Day ${w.longestDay.day}` });
  if (w.busiestDay) tiles.push({ label: 'Busiest day', value: `${w.busiestDay.moments} moments`, note: `Day ${w.busiestDay.day}` });
  if (w.topMood) tiles.push({ label: 'Trip mood', value: w.topMood });
  if (w.gainM >= 20) tiles.push({ label: 'Climbed', value: `${w.gainM.toLocaleString('en-IN')} m` });
  if (w.movingHours >= 0.1) tiles.push({ label: 'On the move', value: w.movingHours >= 1 ? `${w.movingHours} h` : `${Math.round(w.movingHours * 60)} min` });
  if (highest && w.photos > 0) tiles.push({ label: 'Photos', value: String(w.photos) });
  if (w.voiceNotes > 0) tiles.push({ label: 'Voice notes', value: String(w.voiceNotes) });
  return { big, tiles: tiles.slice(0, 4) }; // a lone last tile stretches to the full width
}
