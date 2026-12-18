import assert from 'node:assert/strict';
import test from 'node:test';
import { featuredYear, wrappedYear } from '../yearInTravel';

test('January shows the year that just ended; the rest of the year shows this year so far', () => {
  assert.deepEqual(featuredYear(new Date(2027, 0, 12)), { year: 2026, finished: true });
  assert.deepEqual(featuredYear(new Date(2027, 0, 31, 23)), { year: 2026, finished: true });
  assert.deepEqual(featuredYear(new Date(2027, 1, 1)), { year: 2027, finished: false });
  assert.deepEqual(featuredYear(new Date(2026, 11, 16)), { year: 2026, finished: false });
});

test('a wrapped link opens this year or last year, never another', () => {
  const now = new Date(2027, 0, 12);
  assert.equal(wrappedYear('2026', now), 2026);
  assert.equal(wrappedYear(['2026'], now), 2026);
  assert.equal(wrappedYear('2027', now), 2027);
  assert.equal(wrappedYear('2019', now), 2027);
  assert.equal(wrappedYear(undefined, now), 2027);
  assert.equal(wrappedYear('nonsense', now), 2027);
});
