/**
 * What still works while photos are uploading (see standInCloud.ts). A first backup can take many
 * minutes on a slow connection, and switching it on to make a trip link starts one.
 */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { withJournalLock } from '../journalGate';
import { ME, add, backupFinished, cloud, deleteTripAndLink, ensureEverydayTrip, freshStart, meanwhile, phone, pushTripNow, shareTripStory, shared, slowUpload, stopTripStory, syncAll, uploadStoryCard, withBackupStopped } from './standInCloud';

const tick = () => new Promise(resolve => setTimeout(resolve, 5));
/** True when it is done before a photo that never finishes. */
const doneSoon = (work: Promise<unknown>) => Promise.race([work.then(() => true), new Promise<false>(r => setTimeout(() => r(false), 400))]);

beforeEach(freshStart);

/** A backup that has sent the words and one photo, and is busy with the second photo of three. */
async function backupBusyWithPhotos() {
  await add.moment('first');
  for (const id of ['photo-1', 'photo-2', 'photo-3']) await add.photo(id, 'first');
  const second = slowUpload('photo-2');
  const third = slowUpload('photo-3');
  const backup = syncAll(ME);
  await second.begun;
  return { backup, second, third };
}

test('the first trip link works while the backup that was switched on for it is still sending photos', async () => {
  const { backup, second, third } = await backupBusyWithPhotos();
  await add.moment('written-just-now');
  const sharing = shareTripStory((await phone.getTrip('trip'))!, ME, { photoWaitMs: 20 });
  await tick();
  second.finish();
  assert.equal(await doneSoon(sharing), true, 'the link does not wait for the last photo');
  const { url, pendingUploads } = await sharing;
  assert.equal(pendingUploads, 1, 'and it says that a photo is still on its way');
  assert.equal(shared.length, 1);
  assert.ok(shared[0].includes(url));
  assert.deepEqual(cloud.has('entries'), ['first', 'written-just-now']);
  assert.equal(cloud.rows.trips.get('trip')?.visibility, 'link');
  third.finish();
  assert.deepEqual((await backup).errors, []);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1', 'photo-2', 'photo-3']);
});

test('without a backup running, a trip link waits for its photos, so whoever opens it first sees them', async () => {
  await add.moment('first');
  await add.photo('photo-1', 'first');
  const { pendingUploads } = await shareTripStory((await phone.getTrip('trip'))!, ME);
  assert.equal(pendingUploads, 0);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1']);
});

test('a moment deleted before sharing is not in the story', async () => {
  await add.moment('keep');
  await add.moment('delete-me');
  await syncAll(ME);
  await phone.deleteEntry('delete-me');
  await shareTripStory((await phone.getTrip('trip'))!, ME);
  assert.deepEqual(cloud.has('entries'), ['keep']);
});

test('a link that could not be published is undone', async () => {
  cloud.refuse = table => (table === 'trips' ? { code: 'XX000', message: 'no' } : null);
  await assert.rejects(shareTripStory((await phone.getTrip('trip'))!, ME), /publish the story/);
  const trip = await phone.getTrip('trip');
  assert.deepEqual([trip?.visibility, trip?.share_id, shared.length], ['private', null, 0]);
});

test('saving a journey waits for one photo at most', async () => {
  const { backup, second, third } = await backupBusyWithPhotos();
  await phone.updateTrip('trip', { title: 'New name' });
  const saving = pushTripNow(ME, 'trip');
  second.finish();
  assert.equal(await doneSoon(saving), true, 'done while the third photo is still going');
  assert.equal(cloud.rows.trips.get('trip')?.title, 'New name');
  third.finish();
  assert.deepEqual((await backup).errors, []);
});

test('turning a trip link off waits for no photo at all', async () => {
  await shareTripStory((await phone.getTrip('trip'))!, ME);
  const { backup, second, third } = await backupBusyWithPhotos();
  const stopping = stopTripStory((await phone.getTrip('trip'))!, ME);
  assert.equal(await doneSoon(stopping), true);
  assert.equal(await stopping, 'stopped');
  assert.equal(cloud.rows.trips.get('trip')?.visibility, 'private');
  second.finish();
  third.finish();
  assert.deepEqual((await backup).errors, []);
  await syncAll(ME);
  assert.equal(cloud.rows.trips.get('trip')?.visibility, 'private', 'the backup keeps it off');
  assert.equal(await phone.countPendingSync(), 0);
});

test('the diary opens while a backup runs, also with a second everyday journal that is empty', async () => {
  const { id } = await ensureEverydayTrip();
  await phone.upsertTrip({ ...(await phone.getTrip(id))!, id: `${id}-later` });
  const { backup, second, third } = await backupBusyWithPhotos();
  assert.equal(await doneSoon(ensureEverydayTrip()), true);
  assert.equal((await ensureEverydayTrip()).id, id);
  // With a page in it, the page moves over first.
  await add.moment('page', `${id}-later`);
  second.finish();
  third.finish();
  await ensureEverydayTrip();
  assert.deepEqual((await phone.listEntries(id)).map(e => e.id), ['page']);
  await backup;
});

/** A journey whose trip link is on, with the public picture chats show for it. */
async function sharedJourney() {
  await add.moment('first');
  await shareTripStory((await phone.getTrip('trip'))!, ME);
  const trip = (await phone.getTrip('trip'))!;
  await uploadStoryCard(trip.share_id!, 'file:///card.jpg', 'as it looks now');
  return trip;
}
const story = () => cloud.rows.trips.get('trip')?.visibility ?? 'gone';

test('deleting a journey turns its link off at once, also when no backup follows', async () => {
  await deleteTripAndLink(await sharedJourney(), ME);
  await tick();
  assert.deepEqual([story(), cloud.cards.size], ['private', 0], 'nobody can open it, although backup may be off');
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([story(), cloud.has('entries').length], ['gone', 1], 'the next backup deletes the journey itself');
});

test('deleted without signal: the link and its picture go before the journey does', async () => {
  const trip = await sharedJourney();
  cloud.online = false;
  await deleteTripAndLink(trip, ME);
  await tick();
  assert.ok((await syncAll(ME)).errors.length > 0);
  assert.deepEqual([story(), cloud.cards.size], ['link', 1]);
  cloud.online = true;
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([story(), cloud.cards.size], ['gone', 0]);
});

test('the signal drops between the link and its picture: the picture goes later, before the journey', async () => {
  const trip = await sharedJourney();
  meanwhile.set('remove story-cards', async () => { cloud.online = false; });
  await deleteTripAndLink(trip, ME);
  await tick();
  cloud.online = true;
  assert.deepEqual([story(), cloud.cards.size], ['private', 1]);
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([story(), cloud.cards.size], ['gone', 0]);
});

test('a link the server could not turn off yet keeps its journey: gone first, the public picture would stay for good', async () => {
  const trip = await sharedJourney();
  const busy = async () => { throw new Error('the server is busy'); };
  meanwhile.set('update trips', busy);
  await deleteTripAndLink(trip, ME);
  await tick();
  meanwhile.set('update trips', busy);
  await syncAll(ME);
  assert.deepEqual([story(), cloud.cards.size, await phone.getTrip('trip')], ['link', 1, null]);
  await syncAll(ME);
  assert.deepEqual([story(), cloud.cards.size], ['gone', 0]);
});

test('signing out stops the photos that are left; they stay on the phone for next time', async () => {
  const { backup, second } = await backupBusyWithPhotos();
  const signingOut = withJournalLock(async () => { cloud.signedIn = null; });
  second.finish();
  assert.equal(await doneSoon(signingOut), true, 'signing out waits for one photo, not for all');
  await backup;
  assert.deepEqual(cloud.has('entry_media'), ['photo-1', 'photo-2']);
  cloud.signedIn = ME;
  meanwhile.clear();
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(cloud.has('entry_media'), ['photo-1', 'photo-2', 'photo-3']);
});

test('removing the journals from the phone lets a running backup finish, so no photo is lost', async () => {
  const { id: oldDiary } = await ensureEverydayTrip();
  const { second, third } = await backupBusyWithPhotos();
  const removing = phone.wipeLocalData(backupFinished());
  const diary = ensureEverydayTrip();
  second.finish();
  await tick();
  assert.ok(await phone.getTrip('trip'), 'the third photo is still going');
  third.finish();
  await removing;
  assert.equal(await phone.getTrip('trip'), null);
  assert.notEqual((await diary).id, oldDiary, 'a diary opened meanwhile is a new one: what is written in it stays');
  assert.ok(await phone.getTrip((await diary).id));
  assert.deepEqual([cloud.has('entries'), cloud.has('entry_media')], [['first'], ['photo-1', 'photo-2', 'photo-3']]);
});

test('deleting the account: the photo on its way arrives first, and none follows', async () => {
  const { backup, second } = await backupBusyWithPhotos();
  let filesWhenDeleting: string[] = [];
  const deleting = withBackupStopped(async () => {
    filesWhenDeleting = [...cloud.files];
    cloud.files.clear();
    await phone.wipeLocalData(backupFinished());
  });
  await tick();
  assert.deepEqual(filesWhenDeleting, [], 'not while a photo is on its way');
  second.finish();
  assert.equal(await doneSoon(deleting), true, 'it does not wait for the photos that are left');
  await backup;
  assert.deepEqual([filesWhenDeleting, [...cloud.files]], [['me/photo-1.jpg', 'me/photo-2.jpg'], []]);
  assert.deepEqual((await syncAll(ME)).errors, [], 'if it could not be deleted, backups go on as before');
});
