import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onJourneyDays, travelEvidence } from '../evidence';
import { computeTravelStats, journeyTaken } from '../travelStats';

const munnarPin = { trip_id: 'm', recorded_at: '2026-03-10T09:00:00Z', mood: null, place_name: 'Munnar', weather: null, latitude: 10.09, longitude: 77.06, region: 'Kerala', country_code: 'IN' };
const typed = { trip_id: 'm', recorded_at: '2026-03-10T10:00:00Z', mood: null, place_name: 'Munnar', weather: null, latitude: null, longitude: null, region: 'Kerala', country_code: 'IN' };
const trip = (id: string, place_key: string | null, destination: string | null = null) => ({ id, title: id, destination, place_key, starts_on: '2026-03-09', ends_on: '2026-03-12', status: 'completed' });
const route = (lat: number, lng: number) =>
  Array.from({ length: 5 }, (_, i) => ({ recorded_at: new Date(Date.parse('2026-03-10T08:00:00Z') + i * 60_000).toISOString(), latitude: lat + i * 0.001, longitude: lng, accuracy_m: 10 }));

test('a moment pinned with GPS verifies the journey, its state and country', () => {
  const ev = travelEvidence({ trips: [trip('m', 'munnar')], entries: [munnarPin], trackPointsByTrip: {} });
  assert.ok(ev.trips.has('m'));
  assert.ok(ev.states.has('kerala'));
  assert.ok(ev.countries.has('IN'));
});

test('a place typed in (no GPS) counts, but is not verified', () => {
  const ev = travelEvidence({ trips: [trip('m', 'munnar')], entries: [typed], trackPointsByTrip: {} });
  assert.equal(ev.trips.size, 0);
  assert.equal(ev.states.size, 0);
  const stats = computeTravelStats({ trips: [trip('m', 'munnar')], entries: [typed], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 }, '2026-12-31');
  assert.deepEqual(stats.states, ['Kerala']);
  assert.deepEqual(stats.verifiedStates, []);
  assert.equal(stats.trips, 1);
  assert.equal(stats.verifiedTrips, 0);
});

test('GPS in Munnar does not verify a journey that claims Everest Base Camp', () => {
  const ev = travelEvidence({ trips: [trip('m', 'everest-base-camp')], entries: [munnarPin], trackPointsByTrip: {} });
  assert.ok(!ev.trips.has('m'));
  assert.ok(!ev.countries.has('NP'));
  // What GPS did see still counts: Kerala.
  assert.ok(ev.states.has('kerala'));
});

test('a route recorded near the destination verifies it', () => {
  const ev = travelEvidence({ trips: [trip('e', 'everest-base-camp')], entries: [], trackPointsByTrip: { e: route(27.95, 86.8) } });
  assert.ok(ev.trips.has('e'));
  assert.ok(ev.countries.has('NP'));
  assert.ok(ev.states.has('koshi'));
});

test('a typed destination is verified by any GPS on the journey, but proves only what GPS saw', () => {
  const ev = travelEvidence({ trips: [trip('s', null, 'Switzerland')], entries: [{ ...munnarPin, trip_id: 's' }], trackPointsByTrip: {} });
  assert.ok(ev.trips.has('s'));
  assert.ok(!ev.countries.has('CH'));
  assert.ok(ev.countries.has('IN'));
});

test('a GPS pin from before the journey (a packing note at home) does not verify it', () => {
  const t = trip('m', 'munnar');
  assert.equal(onJourneyDays('2026-03-10T09:00:00Z', t), true);
  assert.equal(onJourneyDays('2026-03-01T09:00:00Z', t), false, 'before the start');
  assert.equal(onJourneyDays('2026-03-20T09:00:00Z', t), false, 'after the end');
  assert.equal(onJourneyDays(undefined, t), true, 'no time: not held against it');
  assert.equal(onJourneyDays('2026-01-01T09:00:00Z', { starts_on: null, ends_on: null }), true, 'no dates');
  const early = { ...munnarPin, recorded_at: '2026-03-01T09:00:00Z' };
  const ev = travelEvidence({ trips: [t], entries: [early], trackPointsByTrip: {} });
  assert.ok(!ev.trips.has('m'));
});

test('a journey counts once taken: started, or with a route recorded on it', () => {
  const planned = { ...trip('p', 'munnar'), starts_on: '2026-12-20', ends_on: '2026-12-24', status: 'active' };
  assert.equal(journeyTaken(planned, [], '2026-12-06'), false, 'new journeys are "active" before they start');
  assert.equal(journeyTaken(planned, [], '2026-12-21'), true);
  assert.equal(journeyTaken(planned, [], '2026-12-06', { p: route(10.09, 77.06) }), true, 'a route was recorded');
  assert.equal(journeyTaken(planned, [], '2026-03-01', { p: route(10.09, 77.06) }), false, 'not a route dated after today');
  const undated = { ...planned, starts_on: null, ends_on: null };
  assert.equal(journeyTaken(undated, [], '2026-12-06'), false);
  assert.equal(journeyTaken(undated, [{ ...typed, trip_id: 'p' }], '2026-12-06'), true);
  assert.equal(journeyTaken(undated, [], '2026-12-06', { p: route(10.09, 77.06) }), true, 'route only, no dates');
});

test('notes in a journey not taken yet add no places, states or countries', () => {
  const planned = { ...trip('p', null, 'Paris'), starts_on: '2026-12-20', ends_on: '2026-12-24', status: 'active' };
  const note = { ...typed, trip_id: 'p', place_name: 'Le Marais', region: 'Île-de-France', country_code: 'FR' };
  const stats = computeTravelStats({ trips: [planned], entries: [note], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 }, '2026-12-06');
  assert.equal(stats.trips, 0);
  assert.deepEqual(stats.states, []);
  assert.equal(stats.countries, 0);
  const later = computeTravelStats({ trips: [planned], entries: [note], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 }, '2026-12-21');
  assert.equal(later.trips, 1);
  assert.equal(later.countries, 1);
  // Everyday journal moments belong to no listed journey: they still count.
  const everyday = computeTravelStats({ trips: [planned], entries: [{ ...note, trip_id: 'everyday' }], trackPointsByTrip: {}, photos: 0, voiceNotes: 0 }, '2026-12-06');
  assert.equal(everyday.countries, 1);
});

test('a place of the world list: recorded live proves the journey; near it, or in its country, proves the place', () => {
  const near = travelEvidence({ trips: [trip('p', 'paris', 'Paris')], entries: [], trackPointsByTrip: { p: route(48.85, 2.35) } });
  assert.ok(near.trips.has('p'));
  assert.deepEqual([...near.countries], ['FR']);
  // Typed "Paris", but the route is in Munnar: a real journey, no proof of France.
  const away = travelEvidence({ trips: [trip('p', 'paris', 'Paris')], entries: [], trackPointsByTrip: { p: route(10.09, 77.06) } });
  assert.ok(away.trips.has('p'));
  assert.equal(away.countries.size, 0);
  // A whole state has no one position: a moment pinned in it proves it, a route alone only the journey.
  const state = travelEvidence({ trips: [trip('m', 'kerala', 'Kerala')], entries: [munnarPin], trackPointsByTrip: {} });
  assert.ok(state.trips.has('m') && state.states.has('kerala'));
  const line = travelEvidence({ trips: [trip('m', 'kerala', 'Kerala')], entries: [], trackPointsByTrip: { m: route(10.09, 77.06) } });
  assert.ok(line.trips.has('m'));
  assert.equal(line.states.size, 0);
});
