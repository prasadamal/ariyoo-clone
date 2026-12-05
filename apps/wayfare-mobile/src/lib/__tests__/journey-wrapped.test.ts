import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildJourneyWrapped, isTrackedJourney, personaFor, wrappedHighlights } from '../journeyWrapped';

// Midday local times, so the day is the same in every time zone the tests run in.
const at = (day: string, hh: number, mm = 0) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hh, mm).toISOString(); // minutes past 59 roll into the next hour
};
/** A walk north along a meridian: 0.001° of latitude is about 111 m. */
function walk(day: string, startHour: number, steps: number, altFrom = 1000, altStep = 0) {
  return Array.from({ length: steps }, (_, i) => ({
    latitude: 12 + i * 0.001,
    longitude: 77,
    recorded_at: at(day, startHour, i), // one point a minute
    altitude_m: altFrom + i * altStep,
    accuracy_m: 10,
  }));
}

test('a journey counts as tracked only with a real recorded route', () => {
  assert.equal(isTrackedJourney({ gpsPoints: 0, distanceKm: 0 }), false);
  assert.equal(isTrackedJourney({ gpsPoints: 1, distanceKm: 3 }), false);
  assert.equal(isTrackedJourney({ gpsPoints: 50, distanceKm: 0.05 }), false);
  assert.equal(isTrackedJourney({ gpsPoints: 50, distanceKm: 4.2 }), true);
});

test('journey wrapped adds up distance, the longest day, time moving, moments and places', () => {
  // Day 3's walk carries on from where day 1's ended.
  const points = [...walk('2026-08-10', 9, 31), ...walk('2026-08-12', 10, 61).map(p => ({ ...p, latitude: p.latitude + 0.03 }))];
  const w = buildJourneyWrapped({
    trip: { starts_on: '2026-08-10', ends_on: '2026-08-13' },
    moments: [
      { recorded_at: at('2026-08-10', 11), place_name: 'Manali', mood: '😊 Happy' },
      { recorded_at: at('2026-08-12', 12), place_name: 'Kaza', mood: '😌 Calm' },
      { recorded_at: at('2026-08-12', 13), place_name: 'kaza ', mood: '😊 Happy' },
      { recorded_at: at('2026-08-12', 15), place_name: null, mood: null },
    ],
    points,
    photos: 12,
    voiceNotes: 2,
  });
  assert.equal(w.days, 4);
  // 30 + 60 steps of ~111 m.
  assert.ok(w.km > 9.5 && w.km < 10.5, `km ${w.km}`);
  assert.equal(w.longestDay?.day, 3);
  assert.ok(w.longestDay!.km > 6.5 && w.longestDay!.km < 6.8);
  // 30 + 60 one-minute steps; the two-day gap between walks isn't time moving.
  assert.equal(w.movingHours, 1.5);
  assert.deepEqual(w.busiestDay, { day: 3, moments: 3 });
  assert.equal(w.moments, 4);
  // Kaza named twice (different case and a space) is one place; in the order visited.
  assert.deepEqual(w.places, ['Manali', 'Kaza']);
  assert.equal(w.placeCount, 2);
  assert.equal(w.topMood, '😊 Happy');
  assert.equal(w.photos, 12);
  assert.equal(w.voiceNotes, 2);
});

test('a flight in the middle of a route is not counted as distance or as a long day', () => {
  const morning = walk('2026-09-01', 9, 11);
  // Two hours later, 1,000 km away (a flight), then a short walk there.
  const there = walk('2026-09-01', 12, 11).map(p => ({ ...p, latitude: p.latitude + 9 }));
  const w = buildJourneyWrapped({ trip: { starts_on: null, ends_on: null }, moments: [], points: [...morning, ...there], photos: 0, voiceNotes: 0 });
  assert.ok(w.km < 3, `km ${w.km}`);
  assert.ok(w.longestDay!.km < 3);
  assert.equal(w.days, 1);
});

test('climb and highest point come from the route; the persona follows the journey', () => {
  const w = buildJourneyWrapped({ trip: { starts_on: '2026-08-10', ends_on: '2026-08-10' }, moments: [], points: walk('2026-08-10', 9, 41, 3000, 20), photos: 0, voiceNotes: 0 });
  assert.equal(w.maxAltitudeM, 3800);
  assert.ok(w.gainM >= 780);
  assert.equal(w.persona.title, 'High-altitude wanderer');
  assert.equal(personaFor({ km: 800, maxAltitudeM: 200, gainM: 100, photos: 0, moments: 0, days: 5 }).title, 'Road warrior');
  assert.equal(personaFor({ km: 40, maxAltitudeM: null, gainM: 0, photos: 60, moments: 3, days: 3 }).title, 'Shutterbug');
  assert.equal(personaFor({ km: 8, maxAltitudeM: null, gainM: 0, photos: 2, moments: 3, days: 4 }).title, 'Slow traveller');
  assert.equal(personaFor({ km: 40, maxAltitudeM: null, gainM: 0, photos: 2, moments: 3, days: 1 }).title, 'Explorer');
});

test('the card shows four big numbers and at most four tiles, nothing twice and no zeros', () => {
  // High up, with photos: the top altitude is a big number, photos move to a tile.
  const high = buildJourneyWrapped({
    trip: { starts_on: '2026-08-10', ends_on: '2026-08-11' },
    moments: [
      { recorded_at: at('2026-08-10', 11), place_name: 'Leh', mood: '😌 Calm' },
      { recorded_at: at('2026-08-10', 12), place_name: null, mood: '😌 Calm' },
    ],
    points: walk('2026-08-10', 9, 41, 3000, 20),
    photos: 7,
    voiceNotes: 0,
  });
  const h = wrappedHighlights(high);
  assert.deepEqual(h.big.map(b => b.label), ['on the recorded route', 'days', 'moments written', 'highest point']);
  assert.equal(h.big[3].value, '3,800 m');
  assert.ok(h.tiles.length <= 4);
  assert.deepEqual(h.tiles.map(t => t.label), ['Longest day', 'Busiest day', 'Trip mood', 'Climbed']);
  assert.deepEqual(h.tiles[1], { label: 'Busiest day', value: '2 moments', note: 'Day 1' });
  assert.equal(h.tiles[0].note, 'Day 1');

  // Points an hour apart (battery saver) and no altitude: no "on the move", photos as a big number.
  const sparse = buildJourneyWrapped({
    trip: { starts_on: '2026-09-01', ends_on: '2026-09-01' },
    moments: [],
    points: [0, 1, 2].map(i => ({ latitude: 12 + i * 0.01, longitude: 77, recorded_at: at('2026-09-01', 9 + i), altitude_m: null, accuracy_m: 10 })),
    photos: 1,
    voiceNotes: 2,
  });
  const s = wrappedHighlights(sparse);
  assert.deepEqual(s.big.map(b => `${b.value} ${b.label}`).slice(1), ['1 day', '0 moments written', '1 photo']);
  assert.ok(!s.tiles.some(t => t.label === 'On the move' || t.label === 'Photos'), JSON.stringify(s.tiles));
  assert.equal(s.tiles[s.tiles.length - 1].label, 'Voice notes');
});
