import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acknowledgeLivePush, answersInOrder, parsePendingEnds, retryPendingEnds, revokeLiveShare, stopLiveHere } from '../liveShareLifecycle';

type State = { id: string; lastPushAt?: string };
test('failed revocation keeps the link for retry', async () => {
  let state: State | null = { id: 'old' };
  await assert.rejects(revokeLiveShare({ read: async () => state, write: async value => { state = value; },
    expire: async () => { throw new Error('offline'); } }), /offline/);
  assert.deepEqual(state, { id: 'old' });
  await revokeLiveShare({ read: async () => state, write: async value => { state = value; }, expire: async () => {} });
  assert.equal(state, null);
});
test('revoking an older link cannot clear a newly created link', async () => {
  let state: State | null = { id: 'old' };
  await revokeLiveShare({ read: async () => state, write: async value => { state = value; },
    expire: async () => { state = { id: 'new' }; } });
  assert.deepEqual(state, { id: 'new' });
});
test('an old push cannot resurrect stopped sharing', async () => {
  let state: State | null = null;
  await acknowledgeLivePush({ read: async () => state, write: async value => { state = value; } }, 'old', 'now');
  assert.equal(state, null);
});

test('Stop sharing stops on the phone even when the server cannot be reached, and keeps the end to retry', async () => {
  let state: { id: string } | null = { id: 'a' };
  let pending: string | null = null;
  let stoppedLocal = 0;
  let serverUp = false;
  const ended: string[] = [];
  const deps = {
    read: async () => state,
    write: async (s: { id: string } | null) => { state = s; },
    markPending: async (id: string) => { pending = id; },
    clearPending: async (id: string) => { if (pending === id) pending = null; },
    stopLocal: async () => { stoppedLocal++; assert.equal(state, null); },
    expire: async (id: string) => { if (!serverUp) throw new Error('offline'); ended.push(id); },
  };
  assert.equal(await stopLiveHere(deps), 'pending');
  assert.equal(state, null);
  assert.equal(stoppedLocal, 1);
  assert.equal(pending, 'a');
  const retry = { readPending: async () => (pending ? [pending] : []), clearPending: deps.clearPending, expire: deps.expire };
  assert.equal(await retryPendingEnds(retry), false);
  serverUp = true;
  assert.equal(await retryPendingEnds(retry), true);
  assert.deepEqual(ended, ['a']);
  assert.equal(pending, null);
  assert.equal(await retryPendingEnds(retry), true);
  // Online: ends straight away, nothing left pending; nothing on: 'none'.
  state = { id: 'b' };
  assert.equal(await stopLiveHere(deps), 'ended');
  assert.equal(pending, null);
  assert.equal(await stopLiveHere(deps), 'none');
});

test('several links still to end: one that cannot be ended yet does not hold up the others', async () => {
  let list = ['of-another-account', 'mine'];
  const deps = {
    readPending: async () => list,
    clearPending: async (id: string) => { list = list.filter(p => p !== id); },
    expire: async (id: string) => { if (id !== 'mine') throw new Error('not yours'); },
  };
  assert.equal(await retryPendingEnds(deps), false);
  assert.deepEqual(list, ['of-another-account']);
});

test('the kept list: the older form was one id, and after a week there is nothing left to try', () => {
  const now = Date.UTC(2026, 11, 26);
  const day = 24 * 3600_000;
  assert.deepEqual(parsePendingEnds(null, now), []);
  assert.deepEqual(parsePendingEnds('3f2b7c1e-0000-4000-8000-000000000001', now), [{ id: '3f2b7c1e-0000-4000-8000-000000000001', since: now }]);
  assert.deepEqual(parsePendingEnds(JSON.stringify([{ id: 'old', since: now - 8 * day }, { id: 'new', since: now - day }, { id: 5 }, null]), now), [{ id: 'new', since: now - day }]);
  assert.deepEqual(parsePendingEnds('{"id":"x"}', now), []);
});

test('a live page that asks every half minute: an older answer that comes last is no news', () => {
  const ask = answersInOrder();
  const first = ask();
  const second = ask();
  const third = ask();
  assert.equal(first(), true);
  assert.equal(third(), true); // "Link expired"
  assert.equal(second(), false, 'the position from before it ended stays away');
  assert.equal(ask()(), true);
});
