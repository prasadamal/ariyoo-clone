import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultMomentTime } from '../momentTime';
import { toDayString } from '../format';

const june = new Date(2026, 5, 15, 18, 30);

test('a journey added later: new moments go on its first day, not today', () => {
  const at = defaultMomentTime({ day: null, startsOn: '2026-03-09', endsOn: '2026-03-12', now: june });
  assert.equal(toDayString(new Date(at!)), '2026-03-09');
  assert.equal(new Date(at!).getHours(), 18);
});

test('an earlier day picked above: the moment goes on that day', () => {
  const at = defaultMomentTime({ day: '2026-03-11', startsOn: '2026-03-09', endsOn: '2026-03-12', now: june });
  assert.equal(toDayString(new Date(at!)), '2026-03-11');
});

test('on the road, writing today: now', () => {
  assert.equal(defaultMomentTime({ day: null, startsOn: '2026-06-14', endsOn: '2026-06-18', now: june }), null);
  assert.equal(defaultMomentTime({ day: '2026-06-15', startsOn: '2026-06-14', endsOn: '2026-06-18', now: june }), null);
  // Pre-trip of a journey still ahead, after-trip, and undated journeys: now.
  assert.equal(defaultMomentTime({ day: 'pre', startsOn: '2026-07-01', endsOn: '2026-07-05', now: june }), null);
  assert.equal(defaultMomentTime({ day: 'post', startsOn: '2026-03-09', endsOn: '2026-03-12', now: june }), null);
  const pre = defaultMomentTime({ day: 'pre', startsOn: '2026-03-09', endsOn: '2026-03-12', now: june });
  assert.equal(toDayString(new Date(pre!)), '2026-03-08');
  assert.equal(defaultMomentTime({ day: null, startsOn: null, endsOn: null, now: june }), null);
});
