import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeTravelStats, daysAway, flagEmoji, type StatsEntry, type StatsInput, type StatsTrip } from '../travelStats';
import { buildWrapped, yearCard, yearInWords } from '../wrapped';
import { placesIn } from '../places';

const trip = (id: string, destination: string, place_key: string | null, starts_on: string | null, ends_on: string | null = starts_on, more: Partial<StatsTrip> = {}): StatsTrip =>
  ({ id, title: id, destination, place_key, starts_on, ends_on, status: 'completed', ...more });
const moment = (trip_id: string, at: string, more: Partial<StatsEntry> = {}): StatsEntry =>
  ({ trip_id, recorded_at: new Date(at).toISOString(), mood: null, place_name: null, weather: null, ...more });
const journal = (trips: StatsTrip[], entries: StatsEntry[] = [], more: Partial<StatsInput> = {}): StatsInput =>
  ({ trips, entries, trackPointsByTrip: {}, photos: 0, voiceNotes: 0, ...more });
const km = (input: StatsInput, today = '2026-12-31') => computeTravelStats(input, today).kmTravelled;
const about = (value: number, wanted: number, what: string) => assert.ok(Math.abs(value - wanted) <= wanted * 0.02, `${what}: ${value}, about ${wanted}`);

const dubai = trip('dubai', 'Dubai', 'dubai', '2026-02-01', '2026-02-04');
const toronto = trip('toronto', 'Toronto', 'toronto', '2026-06-01', '2026-06-03');
const munnar = trip('munnar', 'Munnar', 'munnar', '2026-09-10', '2026-09-12');

test('journeys to places nobody recorded a route for still have kilometres', () => {
  // Dubai → Toronto 11,090 km, Toronto → Munnar 13,770 km.
  const stats = computeTravelStats(journal([toronto, munnar, dubai]), '2026-12-31');
  assert.equal(stats.km, 0);
  about(stats.kmTravelled, 24_850, 'the whole way');
  assert.deepEqual([stats.longestHop?.from, stats.longestHop?.to], [{ name: 'Toronto', country: 'CA' }, { name: 'Munnar', country: 'IN' }]);
  // Only what has begun: in July the journey to Munnar is still a plan.
  about(km(journal([toronto, munnar, dubai]), '2026-07-01'), 11_090, 'in July');
  assert.equal(km(journal([dubai])), 0, 'one place is no distance');
  assert.equal(km(journal([])), 0);
});

test('a country or a state is a place too: the way to its nearest place', () => {
  const canada = trip('ca', 'Canada', 'canada', '2026-06-01');
  const toCanada = km(journal([dubai, canada]));
  assert.ok(toCanada > 8_000 && toCanada <= 11_100, `${toCanada}`);
  const kerala = trip('kl', 'Kerala', 'kerala', '2026-07-01');
  const india = trip('in', 'India', 'india', '2026-08-01');
  assert.equal(km(journal([kerala, india])), 0, 'Kerala is in India: nobody knows of a way');
  assert.equal(km(journal([india, munnar])) < 100, true);
  assert.ok(km(journal([dubai, kerala, india])) > 2_000);
  // The same list each time, and never a long one.
  assert.equal(placesIn('IN'), placesIn('IN'));
  assert.ok(placesIn('IN').length <= 120 && placesIn('IN', 'Kerala').length >= 5);
  assert.deepEqual(placesIn('XX'), []);
  // A destination typed before the app knew its country.
  assert.ok(km(journal([dubai, trip('old', 'Canada', 'canada-old', '2026-06-01')])) > 8_000);
  assert.equal(km(journal([dubai, trip('own', 'Grandma', 'grandma', '2026-06-01')])), 0);
});

test('moments say where: a pinned point, else the name of the place', () => {
  const south = trip('s', 'South', 'south', '2026-03-01', '2026-03-09');
  const pinned = [moment('s', '2026-03-01T08:00:00', { latitude: 12.97, longitude: 77.59, country_code: 'IN' }), moment('s', '2026-03-02T18:00:00', { latitude: 9.93, longitude: 76.26, country_code: 'IN' })];
  about(km(journal([south], pinned)), 367, 'Bengaluru to Kochi');
  const named = [moment('s', '2026-03-01T08:00:00', { place_name: 'Bengaluru', region: 'Karnataka', country_code: 'IN' }), moment('s', '2026-03-02T18:00:00', { place_name: 'Kochi', region: 'Kerala', country_code: 'IN' })];
  about(km(journal([south], named)), 367, 'the same without a pin');
  about(km(journal([south], named.map(e => ({ ...e, region: null, country_code: null })))), 367, 'and with the name alone');
  // A name written at home before leaving is a plan, and one in another country a coincidence.
  assert.equal(km(journal([south], [named[0], { ...named[1], recorded_at: new Date('2026-02-20T18:00:00').toISOString() }])), 0);
  assert.equal(km(journal([munnar], [moment('munnar', '2026-09-10T18:00:00', { place_name: 'Toronto' })])), 0);
  // "Beaches I love", all written in one evening: no order, no way.
  assert.equal(km(journal([{ ...south, trip_type: 'collection' }], named)), 0);
});

test('a destination counts although only the airport at home was pinned', () => {
  const kochi = { latitude: 10.15, longitude: 76.39, country_code: 'IN' };
  const there = journal([toronto], [moment('toronto', '2026-06-01T04:00:00', kochi)]);
  about(km(there), 13_600, 'Kochi to Toronto');
  // At the same airport on two days: was Toronto between them, or after? The way that boasts the least counts.
  about(km(journal([toronto], [...there.entries, moment('toronto', '2026-06-03T20:00:00', kochi)])), 13_600, 'at least once');
  // Pinned in the city itself: it is not counted a second time.
  const inTown = moment('toronto', '2026-06-02T10:00:00', { latitude: 43.64, longitude: -79.39, country_code: 'CA' });
  about(km(journal([toronto], [...there.entries, inTown])), 13_600, 'once');
});

test('the home city is where the way begins and ends', () => {
  const home = { city: 'Kochi', country: 'India' };
  const stats = computeTravelStats(journal([dubai], [], { home }), '2026-12-31');
  about(stats.kmTravelled, 2 * 2_770, 'one journey, there and back');
  assert.deepEqual(stats.longestHop?.from, { name: 'Home', country: 'IN' });
  // Still there: not back yet.
  about(km(journal([{ ...dubai, status: 'active' }], [], { home }), '2026-02-03'), 2_770, 'only there');
  // A country alone, words nobody knows, and a journey around the corner.
  assert.ok(km(journal([dubai], [], { home: { city: null, country: 'India' } })) > 2 * 1_200);
  assert.equal(km(journal([dubai], [], { home: { city: 'By the sea', country: '' } })), 0);
  assert.equal(km(journal([munnar], [], { home })), 0, 'Munnar is 90 km away');
});

test('a recorded route still counts where it is longer', () => {
  const walk = Array.from({ length: 11 }, (_, i) => ({ recorded_at: new Date(Date.parse('2026-09-11T02:00:00Z') + i * 600_000).toISOString(), latitude: 10.09 + (i <= 5 ? i : 10 - i) * 0.009, longitude: 77.06, altitude_m: null, accuracy_m: 10 }));
  const stats = computeTravelStats(journal([munnar], [], { trackPointsByTrip: { munnar: walk } }), '2026-12-31');
  about(stats.km, 10, 'up and down the same way');
  about(stats.kmTravelled, 10, 'not 0, though it ends where it began');
  about(km(journal([dubai, munnar], [], { trackPointsByTrip: { munnar: walk } })) - km(journal([dubai, munnar])), 10, 'on top of the way there');
});

test('days away: each day once, up to today, and only of that year', () => {
  assert.equal(daysAway([dubai, toronto], [], '2026-12-31'), 7);
  assert.equal(daysAway([dubai, trip('x', 'Abu Dhabi', 'abu-dhabi', '2026-02-03', '2026-02-05')], [], '2026-12-31'), 5);
  assert.equal(daysAway([dubai], [], '2026-02-02'), 2);
  const newYear = trip('ny', 'Goa', 'goa', '2025-12-30', '2026-01-02');
  assert.equal(daysAway([newYear], [], '2026-12-31', '2026-01-01'), 2);
  assert.equal(daysAway([newYear], [], '2025-12-31', '2025-01-01'), 2);
  const open = trip('open', 'Goa', 'goa', '2026-05-01', null);
  assert.equal(daysAway([open], [moment('open', '2026-05-04T20:00:00')], '2026-12-31'), 4);
  assert.equal(daysAway([open], [], '2026-12-31'), 1);
  assert.equal(daysAway([{ ...open, starts_on: null }], [moment('open', '2026-05-04T20:00:00'), moment('open', '2026-05-04T21:00:00')], '2026-12-31'), 1);
  assert.equal(daysAway([{ ...dubai, trip_type: 'collection' }], [], '2026-12-31'), 0);
});

/** Every number and word of the card, for what must never be on it. */
const card = (input: StatsInput, media: { at: string; audio: boolean }[] = []) => {
  const w = buildWrapped(2026, input, media, '2026-12-31');
  const c = yearCard(w, flagEmoji);
  const labels = [...c.big, ...c.tiles].map(x => x.label.toLowerCase());
  assert.equal(new Set(labels).size, labels.length, `twice: ${labels}`);
  for (const x of [...c.big, ...c.tiles]) assert.ok(!/^(0\b|—|-)/.test(x.value) && !/NaN|Infinity|undefined/.test(`${x.value}${x.note ?? ''}`), `${x.label}: ${x.value}`);
  return { ...c, words: yearInWords(w) };
};

test('the year card of a traveller without a route or a height', () => {
  const pages = ['2026-02-01', '2026-02-02', '2026-06-02', '2026-09-11'].map((d, i) => moment(['dubai', 'dubai', 'toronto', 'munnar'][i], `${d}T19:00:00`, { mood: '😊 Great' }));
  const c = card(journal([dubai, toronto, munnar], pages), [{ at: '2026-06-02T12:00:00Z', audio: false }]);
  assert.deepEqual(c.big.map(b => b.label), ['journeys', 'travelled', 'days away', 'moments written']);
  assert.match(c.big[1].value, /^2[45],\d{3} km$/);
  assert.equal(c.big[2].value, '10');
  assert.deepEqual(c.tiles.map(t => t.label), ['Longest hop', 'Around the Earth', 'Photo', 'Longest trip', 'Busiest month', 'Mood of the year']);
  assert.equal(c.tiles[0].note, '🇨🇦 → 🇮🇳');
  assert.match(c.tiles[1].value, /^6\d% of the way$/);
  assert.match(c.words, /^3 journeys · 2[45],\d{3} km travelled · 3 countries · /);
});

test('the year card with little to tell shows that, and no zeros', () => {
  // One journey, nothing known but its name and days: no kilometres, so none are shown.
  const one = card(journal([munnar]));
  assert.deepEqual(one.big, [{ value: '1', label: 'journey' }, { value: '3', label: 'days away' }]);
  assert.deepEqual(one.tiles, []);
  assert.equal(one.words, '1 journey · The Weekend Wanderer');
  assert.deepEqual(card(journal([])).big, []);
  // With one stretch only, it isn't shown a second time as the longest.
  assert.deepEqual(card(journal([dubai, munnar])).tiles.map(t => t.label), ['Around the Earth', 'Longest trip']);
  // More than once around: Dubai, Toronto, Munnar and Toronto again.
  assert.match(card(journal([dubai, toronto, munnar, { ...toronto, id: 'again', starts_on: '2026-11-01', ends_on: '2026-11-02' }], [], { home: { city: 'Kochi', country: 'India' } })).tiles[1].value, /^1\.\d times$/);
});

test('the highest point comes from the routes or, without one, from the moments pinned', () => {
  const high = moment('munnar', '2026-09-11T10:00:00', { latitude: 10.09, longitude: 77.06, altitude_m: 1532.4 });
  assert.deepEqual(card(journal([munnar], [high])).big.map(b => b.value), ['1', '3', '1,532 m', '1']);
  // By the sea it's nothing to show, and a wrong reading never is.
  assert.ok(!card(journal([munnar], [{ ...high, altitude_m: 12 }])).big.some(b => b.label === 'highest point'));
  assert.ok(!card(journal([munnar], [{ ...high, altitude_m: 11_000 }])).big.some(b => b.label === 'highest point'));
});
