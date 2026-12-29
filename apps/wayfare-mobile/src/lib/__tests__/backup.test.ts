/** What a backup does with everything written, deleted or refused while it runs (see standInCloud.ts). */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { backupState } from '../backupStatus';
import { ME, add, cloud, freshStart, fullPhone, meanwhile, phone, photosOnPhone, saveSharedMoment, syncAll } from './standInCloud';

beforeEach(freshStart);

test('a second moment written while the first one backs up is no problem, and goes up next time', async () => {
  await add.moment('first');
  await add.photo('photo-1', 'first');
  // As on a slow connection: the moments have gone up, the photos are next.
  meanwhile.set('select expenses', async () => {
    await add.moment('second');
    await add.photo('photo-2', 'second');
    await add.money('lunch', 'second');
  });
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1']);
  assert.ok((await phone.countPendingSync()) > 0, 'the second moment still counts as waiting');

  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(cloud.has('entries'), ['first', 'second']);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1', 'photo-2']);
  assert.deepEqual(cloud.has('expenses'), ['lunch']);
  assert.equal(await phone.countPendingSync(), 0);
});

test('money, plans and route points of something written a second ago wait too', async () => {
  await add.moment('first');
  meanwhile.set('upsert trips', async () => {
    await add.trip('new-trip');
    await add.moment('there', 'new-trip');
    await add.plan('plan', 'new-trip');
    await add.routePoint('point', 'new-trip');
  });
  meanwhile.set('upsert entries', async () => {
    await add.moment('second');
    await add.money('lunch', 'second');
  });
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(cloud.has('trips'), ['new-trip', 'trip']);
  assert.deepEqual(cloud.has('entries'), ['first', 'second', 'there']);
  assert.deepEqual([cloud.has('itinerary_items'), cloud.has('track_points'), cloud.has('expenses')], [['plan'], ['point'], ['lunch']]);
  assert.equal(await phone.countPendingSync(), 0);
});

test('a photo deleted while others upload is no problem, and leaves nothing behind in the cloud', async () => {
  await add.moment('first');
  for (const id of ['photo-1', 'photo-2', 'photo-3']) await add.photo(id, 'first');
  meanwhile.set('upload photo-1', () => phone.deleteEntryMedia('photo-3'));
  meanwhile.set('upload photo-2', () => phone.deleteEntryMedia('photo-2'));
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1']);
  assert.deepEqual([...cloud.files], ['me/photo-1.jpg']);
});

test('without a signal the backup only waits; a refusal, or one photo that never arrives, needs a look', async () => {
  const says = async () => {
    const { errors, noAnswer } = await syncAll(ME);
    return backupState({ syncing: false, errors, noAnswer, pending: await phone.countPendingSync(), lastSyncAt: errors.length ? null : 'just now' });
  };
  await add.moment('first');
  await add.photo('photo-1', 'first');
  cloud.online = false;
  assert.equal(await says(), 'offline');
  cloud.oldToken = true;
  assert.equal(await says(), 'offline', 'also after a night, when the sign-in has to be renewed first');

  cloud.online = true;
  meanwhile.set('select entry_media', async () => { cloud.online = false; });
  assert.equal(await says(), 'offline', 'the signal went half-way');

  cloud.online = true;
  cloud.refuse = (table, row) => (table === 'entries' && row.id === 'bad' ? { code: '22001', message: 'value too long' } : null);
  await add.moment('bad');
  meanwhile.set('select expenses', async () => { cloud.online = false; });
  assert.equal(await says(), 'error', 'refused first, and then the signal went');

  cloud.online = true;
  cloud.refuse = () => null;
  meanwhile.set('upload photo-1', async () => { throw new Error('request timeout'); });
  assert.equal(await says(), 'error', 'everything else went up, so it is not the signal');
  assert.equal(await says(), 'verified');
});

test('a photo deleted while it goes up leaves the cloud with the next backup when the signal drops just then', async () => {
  await add.moment('first');
  await add.photo('photo-1', 'first');
  meanwhile.set('upload photo-1', () => phone.deleteEntryMedia('photo-1'));
  meanwhile.set('delete entry_media', async () => { cloud.online = false; });
  await syncAll(ME);
  assert.deepEqual([...cloud.files], ['me/photo-1.jpg'], 'the file got there before the signal went');
  assert.ok((await phone.countPendingSync()) > 0, 'taking it away still counts as waiting');

  cloud.online = true;
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([cloud.has('entry_media'), [...cloud.files]], [[], []]);
  assert.equal(await phone.countPendingSync(), 0);
});

test('photos shared from another app: kept together, or not at all when the phone is full', async () => {
  const pictures = ['one', 'two', 'three'].map(name => ({ path: `file:///cache/${name}.jpg`, mimeType: 'image/jpeg' }));
  fullPhone.at = pictures[1].path;
  await assert.rejects(saveSharedMoment('trip', 'Beach', { files: pictures }), /No space left/);
  assert.deepEqual([await phone.countEntries('trip'), [...photosOnPhone]], [0, []], 'no half moment, and its first picture is gone too');

  fullPhone.at = null;
  await saveSharedMoment('trip', 'Beach', { files: pictures });
  assert.deepEqual([await phone.countEntries('trip'), photosOnPhone.size], [1, 3], 'Save again: one moment, all three pictures');
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([cloud.has('entries').length, cloud.has('entry_media').length, cloud.files.size], [1, 3, 3]);
});

test('a moment deleted before it went up takes its photo along', async () => {
  await add.moment('first');
  meanwhile.set('select expenses', async () => { await add.moment('second'); await add.photo('photo-2', 'second'); });
  meanwhile.set('upload photo-2', () => phone.deleteEntry('second'));
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([cloud.has('entries'), cloud.has('entry_media'), [...cloud.files]], [['first'], [], []]);
});

test('a real refusal is still reported, once, and the rest goes up', async () => {
  await add.moment('good');
  await add.photo('photo-1', 'good');
  await add.moment('bad');
  await add.photo('photo-2', 'bad');
  cloud.refuse = (table, row) => (table === 'entries' && row.id === 'bad' ? { code: '22001', message: 'value too long' } : null);
  assert.deepEqual((await syncAll(ME)).errors, ['entries bad: value too long']);
  assert.deepEqual([cloud.has('entries'), cloud.has('entry_media')], [['good'], ['photo-1']]);
});

test('a photo the cloud refuses while its moment is safely there is reported', async () => {
  await add.moment('first');
  await add.photo('photo-1', 'first');
  cloud.refuse = (table, row) => (row.id === 'photo-1' ? { code: '23514', message: 'not allowed' } : null);
  assert.deepEqual((await syncAll(ME)).errors, ['media photo-1: not allowed']);
  cloud.refuse = () => null;
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1']);
});
