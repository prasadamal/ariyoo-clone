import assert from 'node:assert/strict';
import { test } from 'node:test';
import { galleryCopyOn, photosToCopy } from '../galleryCopyRules';

test('only camera photos are copied, not gallery picks or clips', () => {
  const r = photosToCopy([{ uri: 'a.jpg', fromCamera: true }, { uri: 'b.jpg' }, { uri: 'c.mp4', fromCamera: true, video: {} }]);
  assert.deepEqual(r.map(p => p.uri), ['a.jpg']);
});

test('switch is on by default and off only when turned off', () => {
  assert.equal(galleryCopyOn(null), true);
  assert.equal(galleryCopyOn('on'), true);
  assert.equal(galleryCopyOn('off'), false);
});
