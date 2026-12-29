import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupLabel, backupLine, backupState, phoneOnlyNote, phoneOnlyWarning, phoneOnlyWhat, signOutMessage } from '../backupStatus';

const base = { syncing: false, errors: [] as string[], pending: 0 as number | null, lastSyncAt: '2026-11-23T10:00:00Z' };

test('only a clean sync with zero counted changes is verified', () => {
  assert.equal(backupState(base), 'verified');
  assert.equal(backupState({ ...base, lastSyncAt: null }), 'unverified');
  assert.equal(backupState({ ...base, pending: null }), 'unknown');
  assert.equal(backupState({ ...base, pending: 3 }), 'waiting');
  assert.equal(backupState({ ...base, errors: ['media abc: timeout'] }), 'error');
  assert.equal(backupState({ ...base, syncing: true }), 'syncing');
});

test('no signal is not a fault: it says what waits, and never "backed up"', () => {
  const offline = { ...base, errors: ['TypeError: Network request failed'], noAnswer: true };
  assert.equal(backupState(offline), 'offline');
  assert.equal(backupLabel(offline), 'No connection · saved on this phone');
  assert.equal(backupLabel({ ...offline, pending: null }), 'No connection · saved on this phone');
  assert.equal(backupLabel({ ...offline, pending: 1 }), '1 change waiting for a connection');
  assert.equal(backupLabel({ ...offline, pending: 3 }), '3 changes waiting for a connection');
  assert.match(signOutMessage(offline), /^We couldn’t confirm your journals are backed up/);
  // Something was refused before the signal went: that does need a look.
  assert.equal(backupState({ ...offline, errors: ['trips 12345678: permission denied', ...offline.errors] }), 'error');
});

test('a failed count or failed sync never says "backed up"', () => {
  for (const i of [
    { ...base, errors: ['Network request failed'] },
    { ...base, pending: null },
    { ...base, errors: ['x'] },
    { ...base, lastSyncAt: null },
    { ...base, syncing: true },
  ]) {
    assert.doesNotMatch(signOutMessage(i), /^Your journals are backed up/);
    assert.doesNotMatch(backupLabel(i), /Everything is backed up/);
  }
  assert.match(signOutMessage(base), /^Your journals are backed up/);
});

test('waiting count is pluralised', () => {
  assert.equal(backupLabel({ ...base, pending: 1 }), '1 change waiting to sync');
  assert.match(signOutMessage({ ...base, pending: 2 }), /^2 changes have not synced/);
});

test('the verified label no longer claims "everything"', () => {
  assert.equal(backupLabel(base), 'Backed up');
});

test('phone-only covers and clips are named, with the right plurals', () => {
  assert.equal(phoneOnlyWhat({ covers: 0, clips: 0 }), null);
  assert.equal(phoneOnlyWhat(null), null);
  assert.equal(phoneOnlyWhat({ covers: 1, clips: 0 }), '1 cover photo');
  assert.equal(phoneOnlyWhat({ covers: 2, clips: 1 }), '2 cover photos and 1 video clip');
  assert.equal(phoneOnlyNote({ covers: 0, clips: 3 }), '3 video clips on this phone only');
  assert.equal(phoneOnlyWarning({ covers: 0, clips: 0 }), null);
  assert.match(phoneOnlyWarning({ covers: 1, clips: 0 }) ?? '', /^1 cover photo is kept on this phone only.*deletes it for good/);
  assert.match(phoneOnlyWarning({ covers: 1, clips: 2 }) ?? '', /are kept on this phone only.*deletes them for good.*gallery/);
});

test('Home and Settings share one backup line for every state', () => {
  const signed = { ...base, account: 'signedIn' as const, cloudOn: true, ago: '5 min ago', phoneOnly: { covers: 0, clips: 0 } };
  assert.equal(backupLine(signed), 'Backed up 5 min ago');
  assert.equal(backupLine({ ...signed, phoneOnly: { covers: 1, clips: 1 } }), 'Backed up 5 min ago · 1 cover photo and 1 video clip on this phone only');
  assert.equal(backupLine({ ...signed, pending: 2 }), '2 changes waiting to sync · last backed up 5 min ago');
  assert.match(backupLine({ ...signed, errors: ['x'] }), /^Backup needs attention.*last backed up 5 min ago$/);
  assert.equal(backupLine({ ...signed, errors: ['request timeout'], noAnswer: true, pending: 2 }), '2 changes waiting for a connection · last backed up 5 min ago');
  assert.equal(backupLine({ ...signed, syncing: true, phoneOnly: { covers: 1, clips: 0 } }), 'Syncing…');
  assert.equal(backupLine({ ...signed, cloudOn: false }), 'Cloud backup is off · saved on this phone only');
  assert.equal(backupLine({ ...signed, account: 'guest' }), 'Saved on this phone only · sign in to back up');
  assert.match(backupLine({ ...signed, account: 'offline' }), /^Offline journal mode/);
  assert.equal(backupLine({ ...signed, lastSyncAt: null, ago: null }), 'Backup has not been verified yet');
});
