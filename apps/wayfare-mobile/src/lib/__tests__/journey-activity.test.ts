import assert from 'node:assert/strict';
import test from 'node:test';
import { activityStep, activityUrl, formatActivityKm, kmDue, type StoredActivity } from '../journeyActivityRules';

const now = Date.parse('2026-12-07T10:00:00Z');
const hour = 3600_000;
const stored = (o: Partial<StoredActivity['props']> & { tripId?: string | null }, kmAt = now - hour): StoredActivity => ({
  tripId: o.tripId === undefined ? 'trip-1' : o.tripId,
  kmAt,
  props: { route: true, live: false, startedAt: now - hour, km: '3.2 km', liveUntil: null, ...o },
});

test('nothing running and nothing wanted: no Live Activity', () => {
  assert.deepEqual(activityStep(null, false, { tripId: null, liveUntil: null }, now), { kind: 'none' });
});

test('starting a recording starts the activity with a fresh timer and no distance yet', () => {
  const step = activityStep(null, false, { tripId: 'trip-1', liveUntil: null }, now);
  assert.equal(step.kind, 'start');
  if (step.kind !== 'start') return;
  assert.deepEqual(step.props, { route: true, live: false, startedAt: now, km: null, liveUntil: null });
  assert.equal(step.url, 'wayfare://trip/trip-1');
});

test('stopping everything ends it, even when this phone lost track of what it started', () => {
  assert.deepEqual(activityStep(stored({}), true, { tripId: null, liveUntil: null }, now), { kind: 'end' });
  assert.deepEqual(activityStep(null, true, { tripId: null, liveUntil: null }, now), { kind: 'end' });
});

test('adding a live link to a recording keeps the timer and distance', () => {
  const step = activityStep(stored({}), true, { tripId: 'trip-1', liveUntil: now + 4 * hour }, now);
  assert.equal(step.kind, 'update');
  if (step.kind !== 'update') return;
  assert.equal(step.props.startedAt, now - hour);
  assert.equal(step.props.km, '3.2 km');
  assert.equal(step.props.live, true);
  assert.equal(step.props.liveUntil, now + 4 * hour);
});

test('the same state again changes nothing', () => {
  assert.deepEqual(activityStep(stored({}), true, { tripId: 'trip-1', liveUntil: null }, now), { kind: 'none' });
});

test('a different journey restarts the timer and distance', () => {
  const step = activityStep(stored({}), true, { tripId: 'trip-2', liveUntil: null }, now);
  assert.equal(step.kind, 'update');
  if (step.kind === 'update') {
    assert.equal(step.props.startedAt, now);
    assert.equal(step.props.km, null);
    assert.equal(step.url, 'wayfare://trip/trip-2');
  }
});

test('dismissed by the person (not running): a new one starts', () => {
  assert.equal(activityStep(stored({}), false, { tripId: 'trip-1', liveUntil: null }, now).kind, 'start');
});

test('an expired live link with no recording ends it; live only opens Safety', () => {
  assert.equal(activityStep(stored({ tripId: null, route: false, live: true, liveUntil: now - 1 }), true, { tripId: null, liveUntil: now - 1 }, now).kind, 'end');
  const live = activityStep(null, false, { tripId: null, liveUntil: now + hour }, now);
  assert.equal(live.kind === 'start' && live.url, 'wayfare://safety');
  assert.equal(activityUrl(null), 'wayfare://safety');
});

test('distance reads well and stays hidden under 50 m', () => {
  assert.equal(formatActivityKm(0.01), null);
  assert.equal(formatActivityKm(0.84), '0.8 km');
  assert.equal(formatActivityKm(12.44), '12.4 km');
  assert.equal(formatActivityKm(143.4), '143 km');
  assert.equal(formatActivityKm(Number.NaN), null);
});

test('distance is refreshed at most every two minutes, for the journey being recorded', () => {
  assert.equal(kmDue(stored({}, now - 3 * 60_000), 'trip-1', now), true);
  assert.equal(kmDue(stored({}, now - 30_000), 'trip-1', now), false);
  assert.equal(kmDue(stored({}), 'trip-2', now), false);
  assert.equal(kmDue(null, 'trip-1', now), false);
});
