import assert from 'node:assert/strict';
import test from 'node:test';
import { COVER_GAP, nameInBar } from '../../features/trip/tripBar';

test('the journey\'s name comes into the bar once it has left the cover, never twice', () => {
  const nameEnd = 100;
  assert.equal(nameInBar(0, nameEnd), false);
  assert.equal(nameInBar(-60, nameEnd), false, 'pulled down past the top');
  assert.equal(nameInBar(COVER_GAP + nameEnd, nameEnd), false, 'its last line can still be read on the photo');
  assert.equal(nameInBar(COVER_GAP + nameEnd + 1, nameEnd), true);
  assert.equal(nameInBar(5000, nameEnd), true);
});

test('before the cover is measured the bar does not show the name', () => {
  assert.equal(nameInBar(40, 0), false);
});
