import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guestBackupNotice } from '../guestBackupText';

test('a guest is told their phone journals move to the account, and backing up is a tap away', () => {
  assert.equal(guestBackupNotice({ trips: 0, entries: 0 }), null);
  assert.match(guestBackupNotice({ trips: 1, entries: 4 })!, /^The journey on this phone, with its photos/);
  assert.match(guestBackupNotice({ trips: 3, entries: 0 })!, /^The 3 journeys on this phone/);
  assert.match(guestBackupNotice({ trips: 0, entries: 2 })!, /^Your diary on this phone/);
  assert.match(guestBackupNotice({ trips: 2, entries: 9 })!, /move to this account, private to you/);
  assert.match(guestBackupNotice({ trips: 2, entries: 9 })!, /Tap the cloud on Journeys/);
});
