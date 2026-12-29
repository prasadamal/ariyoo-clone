import assert from 'node:assert/strict';
import { test } from 'node:test';
import { galleryCopyOn, photosToCopy } from '../galleryCopyRules';

test('photos and clips from the camera are copied, not gallery picks', () => {
  const r = photosToCopy([{ uri: 'a.jpg', fromCamera: true }, { uri: 'b.jpg' }, { uri: 'c.mp4', fromCamera: true }, { uri: 'd.mp4' }]);
  assert.deepEqual(r.map(p => p.uri), ['a.jpg', 'c.mp4']);
});

test('switch is on by default and off only when turned off', () => {
  assert.equal(galleryCopyOn(null), true);
  assert.equal(galleryCopyOn('on'), true);
  assert.equal(galleryCopyOn('off'), false);
});
