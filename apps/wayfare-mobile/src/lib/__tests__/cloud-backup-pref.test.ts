import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudBackupDefault, readCloudBackup, writeCloudBackup, type BackupStore } from '../cloudBackupPref';

function memoryStore(init: Record<string, string> = {}): BackupStore & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: async k => data[k] ?? null, setItem: async (k, v) => void (data[k] = v) };
}
const KEY = 'wayfare_cloud_backup_v1:u1';
const yes = async () => true;
const no = async () => false;
const offline = async (): Promise<boolean> => {
  throw new Error('offline');
};

test('a new account with nothing in the cloud starts with backup off, and that is remembered', async () => {
  const store = memoryStore();
  assert.equal(await readCloudBackup('u1', { store, hasSyncedJournal: no, hasCloudJournal: no }), false);
  assert.equal(store.data[KEY], '0');
});

test('an account that already has a cloud journal (new phone) starts with backup on, so it comes back', async () => {
  const store = memoryStore();
  assert.equal(await readCloudBackup('u1', { store, hasSyncedJournal: no, hasCloudJournal: yes }), true);
  assert.equal(store.data[KEY], '1');
});

test('a phone that was already backing this account up keeps doing so after the update', async () => {
  const store = memoryStore({ wayfare_local_owner_v1: 'u1' });
  assert.equal(await readCloudBackup('u1', { store, hasSyncedJournal: yes, hasCloudJournal: offline }), true);
});

test('offline with no saved choice: off for now, nothing saved, so the next launch asks the cloud again', async () => {
  const store = memoryStore();
  assert.equal(await readCloudBackup('u1', { store, hasSyncedJournal: no, hasCloudJournal: offline }), false);
  assert.equal(store.data[KEY], undefined);
});

test('a saved choice wins over everything, and turning it off sticks', async () => {
  const store = memoryStore();
  await writeCloudBackup('u1', false, store);
  assert.equal(await readCloudBackup('u1', { store, hasSyncedJournal: yes, hasCloudJournal: yes }), false);
  await writeCloudBackup('u1', true, store);
  assert.equal(await readCloudBackup('u1', { store, hasSyncedJournal: no, hasCloudJournal: no }), true);
});

test('another account’s synced rows on this phone do not turn backup on', () => {
  assert.equal(cloudBackupDefault({ owner: 'u2', syncedBefore: true, userId: 'u1' }), false);
  assert.equal(cloudBackupDefault({ owner: 'u1', syncedBefore: true, userId: 'u1' }), true);
});
