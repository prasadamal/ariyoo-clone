import assert from 'node:assert/strict';
import { test } from 'node:test';
import { travelEvidence } from '../evidence';
import { computeTravelStats } from '../travelStats';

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
