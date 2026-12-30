/**
 * Trip Partners on the phone (see standInCloud.ts): moments you wrote in someone else's journey, when they
 * are taken out, when you are removed, when adding is closed, and when the owner deletes the journey.
 */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ME, add, cloud, freshStart, phone, photosOnPhone, syncAll } from './standInCloud';

const AT = '2026-12-22T19:00:00.000Z';
const LATER = '2026-12-23T09:00:00.000Z';
const closed = { code: '42501', message: 'new row violates row-level security policy for table "entries"' };

/** Olga's journey "goa", with a moment of hers; this phone's account is a Trip Partner in it. */
async function joined() {
  const trip = { id: 'goa', user_id: 'olga', title: 'Goa', trip_type: 'beach', status: 'active', notes: 'the Wi-Fi password', updated_at: AT };
  cloud.rows.trips.set('goa', trip);
  cloud.rows.entries.set('olgas', { id: 'olgas', trip_id: 'goa', user_id: 'olga', body: 'by Olga', recorded_at: AT, updated_at: AT, created_at: AT });
  cloud.shares = [{ trip_id: 'goa', role: 'partner', owner_id: 'olga', owner_username: 'olga', owner_name: 'Olga', people: 2 }];
  cloud.partnerCards = [{ trip_id: 'goa', title: 'Goa', trip_type: 'beach', destination: 'Goa', starts_on: null, ends_on: null, status: 'active', created_at: AT, updated_at: AT, owner_id: 'olga', owner_username: 'olga', owner_name: 'Olga', can_add: true }];
  // As the real rules: the journey's own row (notes, budget) is never handed to a partner.
  cloud.readable = (table, row) => {
    if (table === 'trips') return row.user_id === ME;
    return cloud.rows.trips.get(row.trip_id)?.user_id === ME || cloud.shares.some(s => s.trip_id === row.trip_id);
  };
  assert.deepEqual((await syncAll(ME)).errors, []);
}
/** A clip: it stays on this phone and never goes to the cloud. */
async function clip(id: string, entry_id: string) {
  const local_uri = `file:///phone/clips/${id}.mp4`;
  photosOnPhone.add(local_uri);
  await phone.upsertEntryMedia({ id, trip_id: 'goa', entry_id, local_uri, storage_path: null, mime_type: 'video/mp4', sync_status: 'local', updated_at: AT });
}
/** The owner takes these out on the server: they go to this account's journal there. */
function movedToMyJournal(ids: string[]) {
  cloud.rows.trips.set('journal', { id: 'journal', user_id: ME, title: 'Everyday journal', trip_type: 'everyday', status: 'active', visibility: 'private', updated_at: LATER });
  for (const id of ids) cloud.rows.entries.set(id, { ...cloud.rows.entries.get(id)!, trip_id: 'journal', updated_at: LATER });
  for (const [id, m] of cloud.rows.entry_media) if (ids.includes(m.entry_id)) cloud.rows.entry_media.set(id, { ...m, trip_id: 'journal' });
}
function removedFromTrip() {
  cloud.shares = [];
  cloud.partnerCards = [];
}
const files = async (entryId: string) => (await phone.listEntryMedia(entryId)).map(m => `${m.trip_id}/${m.mime_type}/${photosOnPhone.has(m.local_uri)}`).sort();

beforeEach(freshStart);

test('a journey you joined is on this phone, without the owner\u2019s notes', async () => {
  await joined();
  const trip = (await phone.getTrip('goa'))!;
  assert.equal(trip.my_role, 'partner');
  assert.equal(trip.notes, null);
  assert.deepEqual((await phone.listEntries('goa')).map(e => e.id), ['olgas']);
});

test('a moment taken out leaves the journey on its writer\u2019s phone too, with its photo and its clip', async () => {
  await joined();
  await add.moment('mine', 'goa');
  await add.photo('photo', 'mine', 'goa');
  await clip('clip', 'mine');
  await syncAll(ME);
  movedToMyJournal(['mine']);
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual((await phone.listEntries('goa')).map(e => e.id), ['olgas']);
  assert.equal((await phone.getEntry('mine'))?.trip_id, 'journal');
  assert.deepEqual(await files('mine'), ['journal/image/jpeg/true', 'journal/video/mp4/true']);
});

test('removed, with the moments moved out: they are in your journal, and the clip only this phone has is kept', async () => {
  await joined();
  await add.moment('mine', 'goa');
  await add.photo('photo', 'mine', 'goa');
  await clip('clip', 'mine');
  await syncAll(ME);
  movedToMyJournal(['mine']);
  removedFromTrip();
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.equal(await phone.getTrip('goa'), null);
  assert.equal((await phone.getEntry('mine'))?.trip_id, 'journal');
  assert.deepEqual(await files('mine'), ['journal/image/jpeg/true', 'journal/video/mp4/true']);
});

test('removed, with the moments kept in the journey: a change that never went up becomes a moment of its own in your journal', async () => {
  await joined();
  await add.moment('sent', 'goa');
  await add.moment('changed', 'goa');
  await add.photo('photo', 'changed', 'goa');
  await syncAll(ME);
  // Changed without signal; meanwhile the owner removes this partner.
  const changed = (await phone.getEntry('changed'))!;
  await phone.upsertEntry({ ...changed, body: 'better words', sync_status: 'pending', updated_at: LATER });
  await add.moment('never-sent', 'goa');
  removedFromTrip();
  // As the real cloud: neither a new row nor a change is taken for a journey you are not in.
  cloud.refuse = (table, row) => (row.trip_id === 'goa' || (cloud.rows[table].get(row.id) && !cloud.readable(table, cloud.rows[table].get(row.id)!)) ? closed : null);
  await syncAll(ME);
  assert.deepEqual((await syncAll(ME)).errors, [], 'nothing is left that the cloud keeps refusing');
  const journal = (await phone.listTrips()).find(t => t.trip_type === 'everyday')!;
  const kept = await phone.listEntries(journal.id);
  assert.deepEqual(kept.map(e => e.body).sort(), ['better words', 'never-sent']);
  assert.deepEqual(await files(kept.find(e => e.body === 'better words')!.id), [`${journal.id}/image/jpeg/true`]);
  assert.equal(cloud.rows.entries.get('changed')?.body, 'changed', 'the version in the journey is as it was');
  assert.equal(new Set([...cloud.rows.entry_media.values()].map(m => m.storage_path)).size, cloud.rows.entry_media.size, 'no two photos share a file');
  assert.equal(await phone.countPendingSync(), 0);
});

test('written after the owner closed adding: it waits on this phone, and the backup says why in plain words', async () => {
  await joined();
  cloud.partnerCards[0].can_add = false;
  cloud.refuse = (table, row) => (table === 'entries' && row.trip_id === 'goa' ? closed : null);
  await add.moment('late', 'goa');
  assert.deepEqual((await syncAll(ME)).errors, ['Adding to Goa is closed. What you wrote is safe here.']);
  assert.equal((await phone.getEntry('late'))?.sync_status, 'pending');
  cloud.refuse = () => ({ code: 'P0001', message: 'You added a lot just now. Try again in a little while.' });
  assert.deepEqual((await syncAll(ME)).errors, ['Goa: You added a lot just now. Try again in a little while.']);
});

test('the last partner has left: the moments that stayed also reach the owner\u2019s new phone', async () => {
  await syncAll(ME);
  cloud.rows.entries.set('pats', { id: 'pats', trip_id: 'trip', user_id: 'pat', body: 'by Pat', recorded_at: AT, updated_at: AT, created_at: AT });
  cloud.leftMoments = ['trip'];
  assert.deepEqual((await syncAll(ME)).errors, []);
  const kept = (await phone.listEntries('trip')).find(e => e.id === 'pats');
  assert.equal(kept?.author_id, 'pat');
  assert.equal((await phone.getTrip('trip'))?.crew_count, 0, 'the owner is alone in it');
});

test('deleting your journey never asks the cloud to delete a partner\u2019s photos', async () => {
  await add.moment('mine');
  await add.photo('photo', 'mine');
  await syncAll(ME);
  await phone.upsertEntry({ id: 'pats', trip_id: 'trip', recorded_at: AT, body: 'by Pat', mood: null, place_name: null, weather: null, latitude: null, longitude: null, altitude_m: null, author_id: 'pat', sync_status: 'synced', updated_at: AT });
  await phone.upsertEntryMedia({ id: 'pats-photo', trip_id: 'trip', entry_id: 'pats', local_uri: '', storage_path: 'pat/pats-photo.jpg', mime_type: 'image/jpeg', author_id: 'pat', sync_status: 'synced', updated_at: AT });
  await phone.deleteTrip('trip');
  assert.deepEqual((await phone.listTombstones()).map(t => t.id).sort(), ['photo', 'trip']);
});
