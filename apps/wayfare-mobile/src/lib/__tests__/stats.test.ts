import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeBadges, sortBadges } from '../badges';
import { cleanTrack, elevationProfile, elevationStats, regionFor, smoothAltitudes, trackDistanceKm, type TrackPoint } from '../geo';
import { sketchPath } from '../routeSketch';
import { computeTravelStats, countryPlaces, countrySummary, daysSoFar, flagEmoji, longestStreak, stateWord, tripDays } from '../travelStats';
import { buildWrapped, whereYouWent } from '../wrapped';

function climb(n: number, start = Date.parse('2026-12-21T02:00:00Z')): TrackPoint[] {
  return Array.from({ length: n }, (_, i) => ({
    recorded_at: new Date(start + i * 600_000).toISOString(),
    latitude: 31.02 + i * 0.009,
    longitude: 78.17,
    altitude_m: 2800 + i * 120,
    accuracy_m: 10,
  }));
}

test('spike filter and distance mirror the server calculation', () => {
  const pts = climb(11);
  // A 1,000 km glitch one second after the first fix must vanish.
  pts.push({ recorded_at: new Date(Date.parse(pts[0].recorded_at) + 1000).toISOString(), latitude: 40, longitude: 78.17, altitude_m: 3000, accuracy_m: 10 });
  // An inaccurate fix is ignored too.
  pts.push({ recorded_at: pts[5].recorded_at, latitude: 10, longitude: 10, altitude_m: 9999, accuracy_m: 500 });
  assert.equal(cleanTrack(pts).length, 11);
  const km = trackDistanceKm(pts);
  assert.ok(km > 9.9 && km < 10.1, `distance ${km}`);
  const elev = elevationStats(pts);
  assert.equal(elev.maxM, 4000);
  assert.equal(elev.gainM, 1200);
});

test('elevation hysteresis ignores GPS altitude noise', () => {
  const noisy: TrackPoint[] = Array.from({ length: 30 }, (_, i) => ({
    recorded_at: new Date(Date.parse('2026-01-01T00:00:00Z') + i * 60_000).toISOString(),
    latitude: 30 + i * 0.0005,
    longitude: 78,
    altitude_m: 2000 + (i % 2 === 0 ? 3 : -3),
  }));
  assert.equal(elevationStats(noisy).gainM, 0);
});

test('a lone GPS height jump is not the highest point', () => {
  const pts: TrackPoint[] = Array.from({ length: 20 }, (_, i) => ({
    recorded_at: new Date(Date.parse('2026-01-01T00:00:00Z') + i * 60_000).toISOString(),
    latitude: 10.08 + i * 0.0005,
    longitude: 77.06,
    altitude_m: i === 9 ? 2400 : 1500 + i,
  }));
  const elev = elevationStats(pts);
  assert.ok(elev.maxM! < 1600, `max ${elev.maxM}`);
  assert.ok(elev.gainM < 50, `gain ${elev.gainM}`);
});

/** A walk north with these heights, one reading a minute. */
const flat = (alts: number[]): TrackPoint[] => alts.map((a, i) => ({
  recorded_at: new Date(Date.parse('2026-01-01T00:00:00Z') + i * 60_000).toISOString(),
  latitude: 10.08 + i * 0.0005,
  longitude: 77.06,
  altitude_m: a,
}));

test('a GPS height jump on the first or last reading is dropped too, and the chart matches', () => {
  const first = elevationStats(flat([2400, 1500, 1501, 1502, 1503, 1504]));
  assert.ok(first.maxM! < 1600, `first ${first.maxM}`);
  assert.ok(first.lossM < 50, `loss ${first.lossM}`);
  const last = elevationStats(flat([1500, 1501, 1502, 1503, 1504, 2400]));
  assert.ok(last.maxM! < 1600, `last ${last.maxM}`);
  assert.ok(last.gainM < 50, `gain ${last.gainM}`);
  assert.deepEqual(smoothAltitudes([1, 2]), [1, 2], 'too few readings to judge');
  const profile = elevationProfile(flat([1500, 1501, 2400, 1503, 1504]));
  assert.ok(Math.max(...profile.map(p => p.alt)) < 1600, 'the chart has no spike either');
  // A real climb keeps its ends.
  assert.deepEqual(smoothAltitudes([1000, 1100, 1200, 1300]), [1000, 1100, 1200, 1300]);
});

test('the drawing of a long route keeps its highest and lowest point', () => {
  // Over a pass and down again: 1,000 points, of which about 120 are drawn.
  const points = flat(Array.from({ length: 1000 }, (_, i) => (i <= 500 ? 3000 + i * 4 : 5000 - (i - 500) * 5)));
  const profile = elevationProfile(points);
  const stats = elevationStats(points);
  assert.ok(profile.length <= 122);
  // "High" and "Low" under the drawing say the same as "High point" above it.
  assert.equal(Math.max(...profile.map(p => p.alt)), stats.maxM);
  assert.equal(Math.min(...profile.map(p => p.alt)), stats.minM);
  // Still in the order of the road.
  assert.deepEqual(profile.map(p => p.km), profile.map(p => p.km).sort((a, b) => a - b));
});

test('the drawing of a route is as long as its distance', () => {
  // Two walks of 5 km with a flight of 2,000 km in between, three hours without a position.
  const walk = climb(6);
  const landed = climb(6, Date.parse(walk[5].recorded_at) + 3 * 3_600_000).map(p => ({ ...p, latitude: p.latitude - 18 }));
  const flown = [...walk, ...landed];
  const km = trackDistanceKm(flown);
  assert.ok(km > 9.9 && km < 10.1, `distance ${km}`);
  assert.equal(elevationProfile(flown).at(-1)!.km, km);
  // Positions without a height (found through Wi-Fi in a town) are part of the way too.
  const bends = climb(11).map((p, i) => (i % 2 ? { ...p, longitude: p.longitude + 0.01, altitude_m: null } : p));
  const profile = elevationProfile(bends);
  assert.equal(profile.length, 6);
  assert.equal(profile.at(-1)!.km, trackDistanceKm(bends));
});

test('a flight up into the mountains is no climb', () => {
  // A walk on flat ground in Delhi, 90 minutes without a position, and 600 m on foot above Leh.
  const delhi = climb(6).map((p, i) => ({ ...p, latitude: 28.6 + i * 0.009, longitude: 77.2, altitude_m: 216 }));
  const leh = climb(6, Date.parse(delhi[5].recorded_at) + 90 * 60_000).map((p, i) => ({ ...p, latitude: 34.15 + i * 0.009, longitude: 77.57, altitude_m: 3500 + i * 120 }));
  const there = elevationStats([...delhi, ...leh]);
  assert.equal(there.gainM, 600);
  assert.equal(there.lossM, 0);
  assert.equal(there.maxM, 4100);
  assert.equal(there.minM, 216);
  // A drive up the same mountain, two hours without signal, still is one: it counts as distance too.
  const drive = climb(6, Date.parse(leh[5].recorded_at) + 2 * 3_600_000).map((p, i) => ({ ...p, latitude: 34.6 + i * 0.009, longitude: 77.57, altitude_m: 5000 }));
  assert.equal(elevationStats([...leh, ...drive]).gainM, 1500);
});

/** A walk north with these heights, one reading every 15 seconds: a route in Precise. */
const every15s = (alts: number[], start = Date.parse('2026-01-01T00:00:00Z'), latitude = 34.15): TrackPoint[] =>
  alts.map((altitude_m, i) => ({ recorded_at: new Date(start + i * 15_000).toISOString(), latitude: latitude + i * 0.0002, longitude: 77.57, altitude_m }));

test('a height that comes late, or is wrong for a while, is no climb', () => {
  // After a jump the phone can go on giving out the old height: here for the first minute in Leh.
  const delhi = every15s([216, 216, 216, 216, 216, 216], undefined, 28.6);
  const leh = every15s([216, 216, 216, 216, 3256, 3257, 3259, 3266, 3272, 3276], Date.parse(delhi[5].recorded_at) + 90 * 60_000);
  assert.deepEqual([elevationStats([...delhi, ...leh]).gainM, elevationStats([...delhi, ...leh]).lossM], [20, 0]);
  // Half a minute 200 m too high, on a flat road: neither up nor down.
  assert.deepEqual([elevationStats(every15s([10, 11, 10, 210, 212, 211, 11, 10, 11])).gainM, elevationStats(every15s([10, 11, 10, 210, 212, 211, 11, 10, 11])).lossM], [0, 0]);
  // A cable car (4 m a second) and a steep road still count, and so does what the phone saw only now and then.
  assert.equal(elevationStats(every15s([1000, 1060, 1120, 1180, 1240, 1300])).gainM, 300);
  assert.equal(elevationStats(every15s([1000, 1000, 1000, 1000, 1045, 1045, 1045, 1045, 1090, 1090])).gainM, 90);
});

test('a route recorded for months still opens', () => {
  // 150,000 readings: about three months of cycling at one every 15 seconds.
  const points = flat(Array.from({ length: 150_000 }, (_, i) => 500 + (i % 400)));
  assert.ok(elevationStats(points).maxM! > 800);
  assert.ok(elevationProfile(points).length <= 122);
  assert.ok(sketchPath(points.map((p, i) => ({ ...p, latitude: 10 + (i % 1000) / 1000 })), 320, 200));
});

test('regionFor pads and enforces a minimum zoom', () => {
  const r = regionFor([{ latitude: 10, longitude: 20 }]);
  assert.equal(r?.latitudeDelta, 0.02);
  assert.equal(regionFor([]), null);
});

test('streaks count consecutive local days', () => {
  const d = (s: string) => new Date(s).toISOString();
  assert.equal(longestStreak([d('2026-03-01T10:00'), d('2026-03-02T09:00'), d('2026-03-02T20:00'), d('2026-03-03T08:00'), d('2026-03-05T08:00')]), 3);
  assert.equal(longestStreak([]), 0);
});

const input = {
  trips: [
    { id: 't1', title: 'KK', destination: 'Kedarkantha', place_key: 'kedarkantha', starts_on: '2026-12-20', ends_on: '2026-12-25', status: 'completed' },
    { id: 't2', title: 'EBC', destination: 'Everest Base Camp', place_key: 'everest-base-camp', starts_on: '2026-04-01', ends_on: '2026-04-14', status: 'active' },
    { id: 't3', title: 'Old', destination: 'Goa', place_key: 'goa', starts_on: '2025-01-01', ends_on: '2025-01-03', status: 'completed' },
  ],
  entries: [
    { trip_id: 't1', recorded_at: new Date('2026-12-21T05:10:00').toISOString(), mood: '🥶 Cold', place_name: 'Juda ka Talab', weather: 'Snow, -4°C' },
    { trip_id: 't1', recorded_at: new Date('2026-12-22T23:30:00').toISOString(), mood: '🔥 Epic', place_name: 'Summit', weather: 'Clear' },
    { trip_id: 't2', recorded_at: new Date('2026-04-03T12:00:00').toISOString(), mood: '🔥 Epic', place_name: 'Namche', weather: 'Rain showers' },
    { trip_id: 't3', recorded_at: new Date('2025-01-02T12:00:00').toISOString(), mood: '😊 Great', place_name: 'Palolem', weather: null },
  ],
  expenses: [
    { trip_id: 't1', amount: 1500, currency: 'INR', spent_on: '2026-12-20' },
    { trip_id: 't2', amount: 9000, currency: 'NPR', spent_on: '2026-04-02' },
  ],
  trackPointsByTrip: { t1: climb(11) },
  photos: 3,
  voiceNotes: 1,
};

test('a journey without an end date lasts until the last day written in it', () => {
  const at = (day: string) => new Date(`${day}T20:00:00`).toISOString();
  const trip = { id: 'on', title: 'Ladakh', destination: null, place_key: null, starts_on: '2026-06-01', ends_on: null, status: 'active' };
  const note = (day: string) => ({ trip_id: 'on', recorded_at: at(day), mood: null, place_name: null, weather: null });
  assert.equal(tripDays(trip, []), 1);
  assert.equal(tripDays(trip, [note('2026-06-09'), note('2026-06-03'), { ...note('2026-08-01'), trip_id: 'another' }]), 9);
  assert.equal(tripDays(trip, [note('2026-05-20')]), 1, 'notes from before it started');
  // Its own dates count when it has them, and the days written when it has none.
  assert.equal(tripDays({ ...trip, ends_on: '2026-06-04' }, [note('2026-06-09')]), 4);
  assert.equal(tripDays({ ...trip, starts_on: null }, [note('2026-06-03'), note('2026-06-03'), note('2026-06-09')]), 2);
  assert.equal(daysSoFar(trip.starts_on, trip.ends_on, at('2026-06-09')), 9, 'the recap picture counts the same');
});

test('travel stats + badges', () => {
  const stats = computeTravelStats(input, '2026-12-31');
  assert.equal(stats.trips, 3);
  assert.equal(stats.completedTrips, 2);
  assert.equal(stats.countries, 2);
  assert.equal(stats.destinations, 3);
  assert.equal(stats.longestTripDays, 14);
  assert.equal(stats.earlyBirdEntries, 1);
  assert.equal(stats.nightOwlEntries, 1);
  assert.equal(stats.snowEntries, 1);
  assert.equal(stats.rainEntries, 1);
  assert.equal(stats.maxAltitudeM, 4000);
  const badges = computeBadges(stats);
  const byId = new Map(badges.map(b => [b.id, b]));
  // Levelled families: 3 journeys is First Steps I (next level at 10); 14 days is Long Haul II.
  assert.equal(byId.get('journeys')?.level, 1);
  assert.equal(byId.get('journeys')?.title, 'First Steps I');
  assert.equal(byId.get('journeys')?.target, 10);
  assert.equal(byId.get('long-trip')?.level, 2);
  // Two countries is Globetrotter I; the old weather and altitude one-offs are gone.
  assert.equal(byId.get('countries')?.level, 1);
  for (const gone of ['thin-air', 'cloud-walker', 'snow-chaser', 'monsoon-soul']) assert.ok(!byId.has(gone), gone);
  assert.ok(badges.length <= 10);
  const sorted = sortBadges(badges);
  assert.ok(sorted[0].earned && !sorted[sorted.length - 1].earned);
});

test('distance badge levels climb by plain rules', () => {
  const base = computeTravelStats(input);
  const at = (km: number) => computeBadges({ ...base, kmTravelled: km }).find(b => b.id === 'distance')!;
  assert.equal(at(999).level, 0);
  assert.equal(at(1000).level, 1);
  assert.equal(at(10000).level, 2);
  assert.equal(at(50000).level, 3);
  assert.equal(at(100000).level, 4);
  assert.equal(at(100000).progress, 1);
  assert.equal(at(5500).progress, 0.5);
});

test('distance travelled uses moment locations when no route was recorded', () => {
  const stats = computeTravelStats({
    trips: [{ id: 'x', title: 'Road trip', destination: null, place_key: null, starts_on: null, ends_on: null, status: 'active' }],
    entries: [
      { trip_id: 'x', recorded_at: '2026-01-01T08:00:00Z', mood: null, place_name: null, weather: null, latitude: 12.97, longitude: 77.59, region: 'Karnataka', country_code: 'IN' },
      { trip_id: 'x', recorded_at: '2026-01-01T18:00:00Z', mood: null, place_name: null, weather: null, latitude: 9.93, longitude: 76.26, region: 'Kerala', country_code: 'IN' },
    ],
    trackPointsByTrip: {},
    photos: 0,
    voiceNotes: 0,
  });
  assert.ok(stats.kmTravelled > 350 && stats.kmTravelled < 400, `${stats.kmTravelled}`); // Bengaluru → Kochi
  assert.deepEqual(stats.states, ['Karnataka', 'Kerala']);
  assert.deepEqual(stats.countryCodes, ['IN']);
});

test('wrapped only counts the chosen year', () => {
  const w = buildWrapped(2026, input, [
    { at: '2026-04-03T12:00:00Z', audio: false },
    { at: '2026-12-21T06:00:00Z', audio: true },
    { at: '2025-01-02T12:00:00Z', audio: false },
  ], '2026-12-31');
  assert.equal(w.stats.trips, 2);
  assert.equal(w.stats.entries, 3);
  assert.equal(w.stats.photos, 1);
  assert.equal(w.stats.voiceNotes, 1);
  assert.equal(w.topMood, '🔥 Epic');
  assert.deepEqual(w.destinations.sort(), ['Everest Base Camp', 'Kedarkantha']);
  assert.deepEqual(w.spendByCurrency, { INR: 1500, NPR: 9000 });
  assert.equal(w.persona.title, 'The Summit Seeker');
  assert.equal(w.busiestMonth, 'December');
  assert.equal(buildWrapped(2024, input).persona.title, 'The Dreamer');
});

test('a planned journey is not a place visited or a journey taken', () => {
  const stats = computeTravelStats(input, '2026-06-01');
  // Kedarkantha (December) hasn't started on 1 June: not counted, nor its state.
  assert.equal(stats.trips, 2);
  assert.equal(stats.destinations, 2);
  assert.ok(!stats.states.includes('Uttarakhand'));
  // Pre-trip notes don't make a December journey part of the year either.
  const w = buildWrapped(2026, input, [], '2026-06-01');
  assert.ok(!w.destinations.includes('Kedarkantha'));
});

test('one state, one count: spellings, case and listed areas', () => {
  const e = (region: string | null, country_code: string | null) => ({ trip_id: 'x', recorded_at: '2026-01-01T08:00:00Z', mood: null, place_name: 'Munnar', weather: null, latitude: null, longitude: null, region, country_code });
  const stats = computeTravelStats({
    trips: [
      { id: 'x', title: 'Trip', destination: null, place_key: null, starts_on: null, ends_on: null, status: 'active' },
      { id: 'y', title: 'Islands', destination: 'Thai Islands', place_key: 'thailand-islands', starts_on: '2026-01-01', ends_on: '2026-01-05', status: 'completed' },
      { id: 'z', title: 'ABC', destination: 'Annapurna Base Camp', place_key: 'annapurna-base-camp', starts_on: '2026-02-01', ends_on: '2026-02-09', status: 'completed' },
    ],
    entries: [e('Kerala', 'IN'), e('Keralam', 'IN'), e('kerala', 'IN'), e('Gandaki Province', 'NP')],
    trackPointsByTrip: {},
    photos: 0,
    voiceNotes: 0,
  }, '2026-12-31');
  assert.deepEqual(stats.statesByCountry, { IN: ['Kerala'], NP: ['Gandaki'] });
  // "Krabi & Phuket" is an area, not a state: Thailand counts, no made-up state.
  assert.ok(stats.countryCodes.includes('TH'));
  assert.ok(!stats.states.some(s => s.includes('&')));
  assert.deepEqual(stats.placesByRegion['IN|Kerala'], ['Munnar']);
});

test('places visited are grouped by country', () => {
  const e = (region: string | null, country_code: string | null) => ({ trip_id: 'x', recorded_at: '2026-01-01T08:00:00Z', mood: null, place_name: null, weather: null, latitude: null, longitude: null, region, country_code });
  const stats = computeTravelStats({
    trips: [{ id: 'x', title: 'Trip', destination: null, place_key: null, starts_on: null, ends_on: null, status: 'active' }],
    entries: [e('Kerala', 'in'), e('Karnataka', 'IN'), e('Kerala', 'IN'), e('Bagmati', 'NP'), e('Somewhere', null)],
    trackPointsByTrip: {},
    photos: 0,
    voiceNotes: 0,
  });
  assert.deepEqual(stats.statesByCountry, { IN: ['Karnataka', 'Kerala'], NP: ['Bagmati'], '': ['Somewhere'] });
});

test('wrapped leaves out journeys that have not started yet', () => {
  const upcoming = { id: 'soon', title: 'Ha Giang', destination: 'Ha Giang', place_key: null, starts_on: '2026-12-10', ends_on: '2026-12-16', status: 'planning' };
  const w = buildWrapped(2026, { ...input, trips: [...input.trips, upcoming] }, [], '2026-11-23');
  assert.ok(!w.destinations.includes('Ha Giang'));
  assert.equal(buildWrapped(2026, { ...input, trips: [...input.trips, upcoming] }, [], '2026-12-11').destinations.includes('Ha Giang'), true);
});

const placeEntry = (place_name: string | null, region: string | null, country_code: string | null) => ({ trip_id: 'x', recorded_at: '2026-01-01T08:00:00Z', mood: null, place_name, weather: null, latitude: null, longitude: null, region, country_code });

test('places visited: states hold the places you went, each counted once', () => {
  const stats = computeTravelStats({
    trips: [],
    entries: [
      placeEntry('Munnar', 'Kerala', 'IN'),
      placeEntry('munnar', 'Kerala', 'IN'),
      placeEntry('Varkala Cliff', 'Kerala', 'IN'),
      placeEntry('Leh', 'Ladakh', 'IN'),
      placeEntry(null, 'Goa', 'IN'),
      placeEntry('Goa', 'Goa', 'IN'),
      placeEntry('Kandy', 'Central Province', 'LK'),
    ],
    trackPointsByTrip: {},
    photos: 0,
    voiceNotes: 0,
  });
  const india = countryPlaces(stats, 'IN');
  assert.deepEqual(india.states.map(s => s.name), ['Goa', 'Kerala', 'Ladakh']);
  assert.deepEqual(india.states.find(s => s.name === 'Kerala')!.places, ['Munnar', 'Varkala Cliff']);
  assert.equal(india.placeCount, 3);
  assert.equal(countrySummary('IN', india.states.length, india.placeCount), '3 states · 3 places');
  const lk = countryPlaces(stats, 'LK');
  assert.equal(countrySummary('LK', lk.states.length, lk.placeCount), '1 province · 1 place');
  assert.equal(countrySummary('', 0, 0), 'Visited');
  assert.equal(stateWord('JP', 2), 'prefectures');
  assert.equal(stateWord('ZZ', 1), 'region');
});

test('where you went: countries when you crossed a border, else states, else destinations', () => {
  const names = { flag: flagEmoji, country: (c: string) => ({ IN: 'India', NP: 'Nepal' } as Record<string, string>)[c] ?? c };
  const base = computeTravelStats({ trips: [], entries: [placeEntry('Leh', 'Ladakh', 'IN'), placeEntry('Pokhara', 'Gandaki', 'NP')], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 });
  const multi = whereYouWent({ stats: base, destinations: ['Ladakh', 'Poon Hill'] }, names)!;
  assert.equal(multi.noun, 'countries');
  assert.equal(multi.count, 2);
  assert.deepEqual(multi.items.map(i => i.name), ['India', 'Nepal']);
  assert.equal(multi.items[0].flag, '🇮🇳');
  const one = computeTravelStats({ trips: [], entries: [placeEntry('Leh', 'Ladakh', 'IN'), placeEntry('Munnar', 'Kerala', 'IN')], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 });
  const states = whereYouWent({ stats: one, destinations: [] }, names)!;
  assert.equal(states.noun, 'states');
  assert.deepEqual(states.items.map(i => i.name), ['Kerala', 'Ladakh']);
  const none = computeTravelStats({ trips: [], entries: [], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 });
  assert.deepEqual(whereYouWent({ stats: none, destinations: ['Somewhere'] }, names), { count: 1, noun: 'place', items: [{ name: 'Somewhere' }], verified: 0 });
  assert.equal(whereYouWent({ stats: none, destinations: [] }, names), null);
});

test('a place abroad stands under its country, without a state', () => {
  const trip = (id: string, place_key: string, destination: string) => ({ id, title: id, destination, place_key, starts_on: '2026-02-01', ends_on: '2026-02-03', status: 'completed' });
  const stats = computeTravelStats({
    trips: [trip('a', 'paris', 'Paris'), trip('b', 'nice', 'Nice'), trip('c', 'country-th', 'Thailand'), trip('d', 'hampi', 'Hampi'), trip('e', 'kerala', 'Kerala')],
    entries: [], trackPointsByTrip: {}, photos: 0, voiceNotes: 0,
  }, '2026-12-31');
  assert.deepEqual(stats.countryCodes, ['FR', 'IN', 'TH']);
  const france = countryPlaces(stats, 'FR');
  assert.deepEqual([france.states, france.elsewhere, france.placeCount], [[], ['Nice', 'Paris'], 2]);
  assert.equal(countrySummary('FR', 0, france.placeCount), '2 places');
  // The country itself is no place inside it, and neither is the state.
  assert.equal(countryPlaces(stats, 'TH').placeCount, 0);
  assert.deepEqual(countryPlaces(stats, 'IN').states, [{ name: 'Karnataka', places: ['Hampi'] }, { name: 'Kerala', places: [] }]);
  // A moment that names the state puts the place there, once.
  const known = { statesByCountry: { FR: ['Île-de-France'] }, placesByRegion: { 'FR|': ['Nice', 'Paris'], 'FR|Île-de-France': ['Paris'] } };
  assert.deepEqual([countryPlaces(known, 'FR').elsewhere, countryPlaces(known, 'FR').placeCount], [['Nice'], 2]);
});
