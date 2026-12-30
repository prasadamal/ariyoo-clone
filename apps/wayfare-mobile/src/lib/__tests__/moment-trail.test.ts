import assert from 'node:assert/strict';
import { test } from 'node:test';
import { momentTrail } from '../momentTrail';

const trip = { starts_on: '2026-12-29', ends_on: '2026-12-31' };
// Kochi, then Munnar (about 85 km east as the crow flies), then a café in Munnar.
const kochi = { latitude: 9.9312, longitude: 76.2673 };
const munnar = { latitude: 10.0889, longitude: 77.0595 };
const cafe = { latitude: 10.0891, longitude: 77.0597 };

test('joins pinned moments in the order they were written, not the order they come in', () => {
  const t = momentTrail([
    { recorded_at: '2026-12-30T08:00:00Z', ...munnar },
    { recorded_at: '2026-12-29T05:00:00Z', ...kochi },
  ], trip);
  assert.deepEqual(t.points, [kochi, munnar]);
  assert.ok(t.km > 80 && t.km < 95, `km ${t.km}`);
});

test('moments without a pin, or outside the journey\u2019s days, are left out', () => {
  const t = momentTrail([
    { recorded_at: '2026-12-20T05:00:00Z', latitude: 12.97, longitude: 77.59 }, // a packing note at home
    { recorded_at: '2026-12-29T05:00:00Z', ...kochi },
    { recorded_at: '2026-12-29T09:00:00Z', latitude: null, longitude: null },
    { recorded_at: '2026-12-30T08:00:00Z', ...munnar },
  ], trip);
  assert.deepEqual(t.points, [kochi, munnar]);
});

test('one pinned moment is no trail', () => {
  assert.deepEqual(momentTrail([{ recorded_at: '2026-12-29T05:00:00Z', ...kochi }], trip), { points: [], km: 0 });
  assert.deepEqual(momentTrail([], trip), { points: [], km: 0 });
});

test('two moments at the same café add no distance', () => {
  const t = momentTrail([
    { recorded_at: '2026-12-30T08:00:00Z', ...munnar },
    { recorded_at: '2026-12-30T08:20:00Z', ...cafe },
  ], trip);
  assert.equal(t.points.length, 2);
  assert.equal(t.km, 0);
});

test('a moment without a time is not placed on the trail', () => {
  const t = momentTrail([
    { recorded_at: null, ...kochi },
    { recorded_at: '2026-12-30T08:00:00Z', ...munnar },
  ], trip);
  assert.deepEqual(t.points, []);
});

test('moments of Trip Partners are not part of the traveller\u2019s own trail', () => {
  const t = momentTrail([
    { recorded_at: '2026-12-29T05:00:00Z', ...kochi },
    { recorded_at: '2026-12-29T09:00:00Z', latitude: 12.97, longitude: 77.59, author_id: 'someone-else' },
    { recorded_at: '2026-12-30T08:00:00Z', ...munnar, author_id: null },
  ], trip);
  assert.deepEqual(t.points, [kochi, munnar]);
});
