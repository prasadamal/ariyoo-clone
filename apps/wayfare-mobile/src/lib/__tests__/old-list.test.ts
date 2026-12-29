/**
 * Once the phone's clock had been set back, the phone handed the backup an old list of moments, and the
 * backup took every newer moment off the phone (seen on Android 16, 24 December 2026). The request code
 * no longer lets that happen (phone-clock.test.ts); the backup also asks again before it removes anything.
 */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ME, add, cloud, freshStart, meanwhile, phone, syncAll } from './standInCloud';

beforeEach(freshStart);

const moments = async () => (await phone.listEntries('trip')).map(e => e.id).sort();
const journeys = async () => (await phone.listTrips()).map(t => t.id).sort();

test('an old list takes nothing off the phone that the cloud still has', async () => {
  await add.moment('first');
  await add.photo('photo', 'first');
  await add.trip('second-journey');
  await syncAll(ME);
  for (const table of ['trips', 'entries', 'entry_media']) cloud.oldLists[table] = [];
  await add.moment('written-now');
  const { errors, removed } = await syncAll(ME);
  assert.deepEqual([errors, removed], [[], 0]);
  assert.deepEqual(await moments(), ['first', 'written-now']);
  assert.deepEqual(await journeys(), ['second-journey', 'trip']);
  assert.equal((await phone.listEntryMedia('first')).length, 1);
});

test('what was deleted on another phone still goes, moments and whole journeys', async () => {
  for (const id of ['keep', 'deleted-elsewhere']) await add.moment(id);
  await add.trip('second-journey');
  await add.moment('in-the-second', 'second-journey');
  await syncAll(ME);
  cloud.rows.entries.delete('deleted-elsewhere');
  cloud.rows.trips.delete('second-journey');
  const { errors, removed } = await syncAll(ME);
  assert.deepEqual([errors, removed], [[], 2]);
  assert.deepEqual(await moments(), ['keep']);
  assert.deepEqual(await journeys(), ['trip']);
});

test('no answer to the second question: nothing goes', async () => {
  for (const id of ['keep', 'deleted-elsewhere']) await add.moment(id);
  await syncAll(ME);
  cloud.rows.entries.delete('deleted-elsewhere');
  // The list of moments comes, then the signal is gone.
  meanwhile.set('select entries', async () => { meanwhile.set('select entries', async () => { cloud.online = false; }); });
  assert.equal((await syncAll(ME)).removed, 0);
  assert.deepEqual(await moments(), ['deleted-elsewhere', 'keep']);
  cloud.online = true;
  assert.equal((await syncAll(ME)).removed, 1);
});
