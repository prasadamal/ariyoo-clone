/**
 * One journey on two phones: what an edit made without signal on this one may change in the cloud, after
 * the other phone changed something too (see standInCloud.ts; the other phone is what the cloud holds).
 */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ME, add, cloud, freshStart, phone, shareTripStory, syncAll } from './standInCloud';

beforeEach(freshStart);

const inCloud = (id = 'trip') => cloud.rows.trips.get(id)!;
const onPhone = async (id = 'trip') => (await phone.getTrip(id))!;
const otherPhone = (patch: Record<string, unknown>, id = 'trip') => cloud.rows.trips.set(id, { ...inCloud(id), ...patch, updated_at: '2026-12-23T08:00:00.000Z' });

test('a trip link stopped on the other phone stays stopped when an older edit arrives from this one', async () => {
  await shareTripStory(await onPhone(), ME);
  const link = inCloud().share_id;
  otherPhone({ visibility: 'private' });
  await phone.updateTrip('trip', { title: 'Renamed without signal' });
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual([inCloud().title, inCloud().visibility], ['Renamed without signal', 'private']);
  assert.equal((await onPhone()).visibility, 'private', 'this phone says so too');
  await shareTripStory(await onPhone(), ME);
  assert.equal(inCloud().visibility, 'link');
  assert.notEqual(inCloud().share_id, link, 'sharing again makes a new link');
});

test('a trip link made on the other phone keeps working', async () => {
  await syncAll(ME);
  otherPhone({ visibility: 'link', share_id: 'made-there' });
  await phone.updateTrip('trip', { title: 'Renamed without signal' });
  await syncAll(ME);
  assert.deepEqual([inCloud().visibility, inCloud().share_id, (await onPhone()).share_id], ['link', 'made-there', 'made-there']);
});

test('a link turned off here goes up with the backup, also after another edit', async () => {
  await shareTripStory(await onPhone(), ME);
  await phone.updateTrip('trip', { visibility: 'private' });
  await phone.updateTrip('trip', { title: 'And renamed' });
  await syncAll(ME);
  assert.deepEqual([inCloud().visibility, inCloud().title], ['private', 'And renamed']);
});

test('a cover made on the other phone is not lost when this one sends two journeys at once', async () => {
  await add.trip('second');
  await syncAll(ME);
  const cover = { style: 'grid', media: ['photo'] };
  otherPhone({ cover_layout: cover });
  await phone.updateTrip('trip', { title: 'Renamed without signal' });
  await phone.updateTrip('second', { cover_layout: JSON.stringify({ style: 'auto', media: [] }) });
  assert.deepEqual((await syncAll(ME)).errors, []);
  assert.deepEqual(inCloud().cover_layout, cover);
  assert.ok(inCloud('second').cover_layout);
});
