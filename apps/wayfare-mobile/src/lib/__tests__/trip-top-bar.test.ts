import assert from 'node:assert/strict';
import test from 'node:test';
import { TRIP_BAR, tripBarAt } from '../../features/trip/tripBar';

test('the journey page always has one arrow in sight, and never the name twice', () => {
  const arrowEnd = 28;
  const nameEnd = 160;
  assert.equal(tripBarAt(0, arrowEnd, nameEnd), 'cover');
  assert.equal(tripBarAt(-60, arrowEnd, nameEnd), 'cover', 'pulled down past the top');
  assert.equal(tripBarAt(arrowEnd, arrowEnd, nameEnd), 'cover');
  assert.equal(tripBarAt(arrowEnd + 1, arrowEnd, nameEnd), 'arrow', 'the arrow on the photo leaves, the bar brings its own');
  assert.equal(tripBarAt(nameEnd - TRIP_BAR, arrowEnd, nameEnd), 'arrow', 'the name can still be read on the photo');
  assert.equal(tripBarAt(nameEnd - TRIP_BAR + 1, arrowEnd, nameEnd), 'name');
  assert.equal(tripBarAt(5000, arrowEnd, nameEnd), 'name');
});

test('before the cover is measured the name does not come before the arrow', () => {
  assert.equal(tripBarAt(10, 28, 0), 'cover');
  assert.equal(tripBarAt(40, 28, 0), 'name');
});
