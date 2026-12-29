import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressAfterMove } from '../movedFolder';

const OLD = 'file:///var/mobile/Containers/Data/Application/1111-AAAA/Documents/';
const NEW = 'file:///var/mobile/Containers/Data/Application/2222-BBBB/Documents/';

test('after an app update on iPhone, saved photos, covers, clips and voice notes get the new address', () => {
  assert.equal(addressAfterMove(`${OLD}journal/a.jpg`, NEW), `${NEW}journal/a.jpg`);
  assert.equal(addressAfterMove(`${OLD}covers/b.jpg`, NEW), `${NEW}covers/b.jpg`);
  assert.equal(addressAfterMove(`${OLD}voice/c%20d.m4a`, NEW), `${NEW}voice/c%20d.m4a`);
  assert.equal(addressAfterMove(`${OLD}video/e.mp4`, NEW), `${NEW}video/e.mp4`);
});

test('nothing else is touched', () => {
  assert.equal(addressAfterMove(`${NEW}journal/a.jpg`, NEW), null, 'already right');
  assert.equal(addressAfterMove('', NEW), null);
  assert.equal(addressAfterMove(null, NEW), null);
  assert.equal(addressAfterMove(`${OLD}journal/a.jpg`, null), null);
  assert.equal(addressAfterMove('file:///var/mobile/Media/DCIM/100APPLE/IMG_1.HEIC', NEW), null, "not one of the app's files");
  assert.equal(addressAfterMove('ph://1234/L0/001', NEW), null);
  assert.equal(addressAfterMove('https://example.org/journal/a.jpg', NEW), null);
});
