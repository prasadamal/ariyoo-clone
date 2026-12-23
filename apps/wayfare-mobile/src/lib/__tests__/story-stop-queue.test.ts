import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addPendingStop, flushPendingStops, isStopPending, listPendingStops, removePendingStop, type PendingStop, type StopStore } from '../storyStopQueue';

function memStore(): StopStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(k) { return data.get(k) ?? null; },
    async setItem(k, v) { data.set(k, v); },
  };
}

const stop: PendingStop = { userId: 'u1', tripId: 't1', shareId: 's-old' };

test('a stop that could not reach the server is kept, once per link', async () => {
  const store = memStore();
  await addPendingStop(store, stop);
  await addPendingStop(store, stop);
  assert.deepEqual(await listPendingStops(store), [stop]);
  assert.equal(isStopPending(await listPendingStops(store), 't1'), true);
  assert.equal(isStopPending(await listPendingStops(store), 't2'), false);
});

test('offline: the stop stays until the server can be reached (backup on or off)', async () => {
  const store = memStore();
  await addPendingStop(store, stop);
  const done = await flushPendingStops(store, 'u1', {
    turnOff: async () => { throw new Error('Network request failed'); },
    stillOpens: async () => true,
  });
  assert.equal(done, 0);
  assert.equal((await listPendingStops(store)).length, 1);
});

test('back online: the old link is turned off and only then forgotten', async () => {
  const store = memStore();
  await addPendingStop(store, stop);
  const off: string[] = [];
  let open = true;
  const done = await flushPendingStops(store, 'u1', {
    turnOff: async s => { off.push(s.shareId); open = false; },
    stillOpens: async () => open,
  });
  assert.deepEqual(off, ['s-old']);
  assert.equal(done, 1);
  assert.deepEqual(await listPendingStops(store), []);
});

test('if the link still opens after the update, it keeps saying "still shared"', async () => {
  const store = memStore();
  await addPendingStop(store, stop);
  const done = await flushPendingStops(store, 'u1', { turnOff: async () => undefined, stillOpens: async () => true });
  assert.equal(done, 0);
  assert.equal((await listPendingStops(store)).length, 1);
});

test("another account's stops wait for that account", async () => {
  const store = memStore();
  await addPendingStop(store, { userId: 'u2', tripId: 't9', shareId: 's-9' });
  let called = false;
  await flushPendingStops(store, 'u1', { turnOff: async () => { called = true; }, stillOpens: async () => false });
  assert.equal(called, false);
  assert.equal((await listPendingStops(store)).length, 1);
});

test('a damaged list reads as empty instead of crashing', async () => {
  const store = memStore();
  store.data.set('wayfare_story_stops_v1', '{not json');
  assert.deepEqual(await listPendingStops(store), []);
  store.data.set('wayfare_story_stops_v1', JSON.stringify([{ userId: 'u1' }, stop]));
  assert.deepEqual(await listPendingStops(store), [stop]);
});

test('two changes at the same moment: neither is lost', async () => {
  const store = memStore();
  await addPendingStop(store, stop);
  const other = { userId: 'u1', tripId: 't2', shareId: 's-2' };
  await Promise.all([removePendingStop(store, stop.shareId), addPendingStop(store, other)]);
  assert.deepEqual(await listPendingStops(store), [other]);
});

test('without a connection only the first is tried; one refusal does not hold up the others', async () => {
  const store = memStore();
  await addPendingStop(store, stop);
  await addPendingStop(store, { userId: 'u1', tripId: 't2', shareId: 's-2' });
  const tried: string[] = [];
  const failing = (message: string) => ({ turnOff: async (s: PendingStop) => { tried.push(s.shareId); throw new Error(message); }, stillOpens: async () => true });
  await flushPendingStops(store, 'u1', failing('TypeError: Network request failed'));
  assert.deepEqual(tried, ['s-old']);
  await flushPendingStops(store, 'u1', failing('permission denied'));
  assert.deepEqual(tried, ['s-old', 's-old', 's-2']);
  assert.equal((await listPendingStops(store)).length, 2);
});
