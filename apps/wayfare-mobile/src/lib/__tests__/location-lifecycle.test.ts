import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumeLocationOnLaunch, stopAllLocation, wantsLocationUpdates } from '../locationLifecycle';

test('route or live link wants location updates', () => {
  assert.equal(wantsLocationUpdates({ tripId: null, live: false }), false);
  assert.equal(wantsLocationUpdates({ tripId: 't1', live: false }), true);
  assert.equal(wantsLocationUpdates({ tripId: null, live: true }), true);
});

function stopIO(live: boolean, endFails = false) {
  const calls: string[] = [];
  return {
    calls,
    io: {
      hasLive: async () => live,
      endLive: async () => { calls.push('endLive'); if (endFails) throw new Error('offline'); },
      clearTrip: async () => { calls.push('clearTrip'); },
      refresh: async () => { calls.push('refresh'); },
    },
  };
}

test('stopping route and live link changes the phone service once, after both are cleared', async () => {
  const { calls, io } = stopIO(true);
  await stopAllLocation(io);
  assert.deepEqual(calls, ['endLive', 'clearTrip', 'refresh']);
});

test('with no live link, only the route is cleared, still one service change', async () => {
  const { calls, io } = stopIO(false);
  await stopAllLocation(io);
  assert.deepEqual(calls, ['clearTrip', 'refresh']);
});

test('a live link that cannot be ended leaves everything as it was (retryable)', async () => {
  const { calls, io } = stopIO(true, true);
  await assert.rejects(stopAllLocation(io), /offline/);
  assert.deepEqual(calls, ['endLive']);
});

function resumeIO(intent: { tripId: string | null; live: boolean }, refreshFails = false) {
  const calls: string[] = [];
  return {
    calls,
    io: {
      intent: async () => intent,
      refresh: async () => { calls.push('refresh'); if (refreshFails) throw new Error('no permission'); },
      clearTrip: async () => { calls.push('clearTrip'); },
    },
  };
}

test('on open, nothing to resume leaves the phone service alone', async () => {
  const { calls, io } = resumeIO({ tripId: null, live: false });
  assert.equal(await resumeLocationOnLaunch(io), 'idle');
  assert.deepEqual(calls, []);
});

test('on open, a recording route or live link starts the phone service again', async () => {
  for (const intent of [{ tripId: 't1', live: false }, { tripId: null, live: true }, { tripId: 't1', live: true }]) {
    const { calls, io } = resumeIO(intent);
    assert.equal(await resumeLocationOnLaunch(io), 'resumed');
    assert.deepEqual(calls, ['refresh']);
  }
});

test('on open, if the service cannot start the route stops claiming to record', async () => {
  const { calls, io } = resumeIO({ tripId: 't1', live: true }, true);
  assert.equal(await resumeLocationOnLaunch(io), 'route-stopped');
  assert.deepEqual(calls, ['refresh', 'clearTrip']);
});
