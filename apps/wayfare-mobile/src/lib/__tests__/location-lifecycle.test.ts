import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movedSince } from '../liveShareLifecycle';
import { resumeLocationOnLaunch, settleLocation, stopAllLocation, wantsLocationUpdates } from '../locationLifecycle';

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

function resumeIO(intent: { tripId: string | null; live: boolean }, refreshFails = false, running = false) {
  const calls: string[] = [];
  return {
    calls,
    io: {
      intent: async () => intent,
      running: async () => running,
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

test('on open, location left on by a live link that ran out while closed is switched off', async () => {
  const { calls, io } = resumeIO({ tripId: null, live: false }, false, true);
  assert.equal(await resumeLocationOnLaunch(io), 'idle');
  assert.deepEqual(calls, ['refresh']);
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

function settleIO(intent: { tripId: string | null; live: boolean }, o: { running?: boolean; startedForLive?: boolean; onScreen?: boolean } = {}) {
  const calls: string[] = [];
  return {
    calls,
    io: {
      intent: async () => intent,
      running: async () => o.running ?? true,
      startedForLive: () => o.startedForLive ?? true,
      onScreen: () => o.onScreen ?? false,
      stop: async () => { calls.push('stop'); },
      relabel: async () => { calls.push('relabel'); },
    },
  };
}

test('a live link that ran out stops the phone\u2019s location service, off screen too', async () => {
  for (const onScreen of [false, true]) {
    const { calls, io } = settleIO({ tripId: null, live: false }, { onScreen });
    assert.equal(await settleLocation(io), 'stopped');
    assert.deepEqual(calls, ['stop']);
  }
});

test('a live link that ran out never interrupts a recording route', async () => {
  const off = settleIO({ tripId: 't1', live: false });
  assert.equal(await settleLocation(off.io), 'kept');
  assert.deepEqual(off.calls, []);
  const on = settleIO({ tripId: 't1', live: false }, { onScreen: true });
  assert.equal(await settleLocation(on.io), 'relabelled');
  assert.deepEqual(on.calls, ['relabel']);
});

test('nothing changes while the link is on, for a route alone, or when location is already off', async () => {
  for (const { calls, io } of [
    settleIO({ tripId: null, live: true }, { onScreen: true }),
    settleIO({ tripId: 't1', live: true }, { onScreen: true }),
    settleIO({ tripId: 't1', live: false }, { onScreen: true, startedForLive: false }),
    settleIO({ tripId: null, live: false }, { onScreen: true, running: false }),
  ]) {
    assert.equal(await settleLocation(io), 'kept');
    assert.deepEqual(calls, []);
  }
});

test('a phone lying still sends its position once, then only after moving 25 m', () => {
  const here = { latitude: 12.9716, longitude: 77.5946 };
  assert.equal(movedSince(null, here, 25), true);
  assert.equal(movedSince(here, here, 25), false);
  assert.equal(movedSince(here, { ...here, latitude: here.latitude + 0.0001 }, 25), false); // about 11 m
  assert.equal(movedSince(here, { ...here, latitude: here.latitude + 0.0003 }, 25), true); // about 33 m
  assert.equal(movedSince(here, here, 0), true);
});
