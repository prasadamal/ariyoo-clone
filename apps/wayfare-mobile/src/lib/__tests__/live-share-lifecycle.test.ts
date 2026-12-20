import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revokeLiveShare, acknowledgeLivePush, stopLiveHere, retryPendingEnd } from '../liveShareLifecycle';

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
  const retry = { readPending: async () => pending, clearPending: deps.clearPending, expire: deps.expire };
  assert.equal(await retryPendingEnd(retry), false);
  serverUp = true;
  assert.equal(await retryPendingEnd(retry), true);
  assert.deepEqual(ended, ['a']);
  assert.equal(pending, null);
  assert.equal(await retryPendingEnd(retry), true);
  // Online: ends straight away, nothing left pending; nothing on: 'none'.
  state = { id: 'b' };
  assert.equal(await stopLiveHere(deps), 'ended');
  assert.equal(pending, null);
  assert.equal(await stopLiveHere(deps), 'none');
});
