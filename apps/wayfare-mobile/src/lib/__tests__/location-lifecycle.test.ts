import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movedSince } from '../liveShareLifecycle';
import { mayReadPosition, onlyApproximate, resumeLocationOnLaunch, settleLocation, stopAllLocation, wantsLocationUpdates, whyNotLocation, type LocationAnswer } from '../locationLifecycle';
import { userMessage } from '../userMessage';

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

function resumeIO(intent: { tripId: string | null; live: boolean }, refreshFails = false, running = false, approximate = false) {
  const calls: string[] = [];
  return {
    calls,
    io: {
      intent: async () => intent,
      running: async () => running,
      onlyApproximate: async () => approximate,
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

test('on open, a live link alone that cannot go on is never called a route', async () => {
  const { calls, io } = resumeIO({ tripId: null, live: true }, true);
  assert.equal(await resumeLocationOnLaunch(io), 'live-paused');
  assert.deepEqual(calls, ['refresh']);
});

test('on open with only the approximate location left, a route stops and a live link goes on', async () => {
  const route = resumeIO({ tripId: 't1', live: false }, false, true, true);
  assert.equal(await resumeLocationOnLaunch(route.io), 'route-stopped');
  assert.deepEqual(route.calls, ['clearTrip', 'refresh']); // cleared first, so the phone\u2019s service stops
  const both = resumeIO({ tripId: 't1', live: true }, false, true, true);
  assert.equal(await resumeLocationOnLaunch(both.io), 'route-stopped');
  assert.deepEqual(both.calls, ['clearTrip', 'refresh']);
  const live = resumeIO({ tripId: null, live: true }, false, true, true);
  assert.equal(await resumeLocationOnLaunch(live.io), 'resumed');
  assert.deepEqual(live.calls, ['refresh']);
});

test('a route needs the exact location, a live link doesn\u2019t, and the traveller reads why', () => {
  const exact = { granted: true, canAskAgain: true, android: { accuracy: 'fine' } };
  const rough = { granted: true, canAskAgain: true, android: { accuracy: 'coarse' } };
  const roughIPhone = { granted: true, canAskAgain: true, ios: { accuracy: 'reduced' } };
  assert.deepEqual([exact, { granted: true, ios: { accuracy: 'full' } }, { granted: true }, rough, roughIPhone].map(onlyApproximate), [false, false, false, true, true]);
  assert.equal(whyNotLocation(exact, 'route'), null);
  assert.equal(whyNotLocation(rough, 'live'), null);
  assert.match(whyNotLocation(rough, 'route')!, /approximate location is too rough/);
  assert.match(whyNotLocation(roughIPhone, 'route')!, /approximate location is too rough/);
  const no = { granted: false, canAskAgain: true, android: { accuracy: 'none' } };
  assert.match(whyNotLocation(no, 'live')!, /permission is required/);
  assert.match(whyNotLocation({ ...no, canAskAgain: false }, 'route')!, /phone\u2019s settings/);
  // What the page shows is this text, not its own "Could not start recording" (userMessage drops long or technical words).
  for (const answer of [rough, no, { ...no, canAskAgain: false }]) {
    const why = whyNotLocation(answer, 'route')!;
    assert.equal(userMessage(new Error(why), 'Could not start recording'), why);
  }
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

function askIO(now: LocationAnswer | 'fails', then: LocationAnswer = now === 'fails' ? { granted: false } : now) {
  const asked = { times: 0 };
  return {
    asked,
    io: {
      now: async () => { if (now === 'fails') throw new Error('no answer'); return now; },
      request: async () => { asked.times += 1; return then; },
    },
  };
}
const PRECISE = { granted: true, android: { accuracy: 'fine' } };
const APPROXIMATE = { granted: true, android: { accuracy: 'coarse' } };

test('location that is allowed already is read without asking the phone, which would close the keyboard', async () => {
  for (const quiet of [true, false]) {
    const { io, asked } = askIO(PRECISE);
    assert.equal(await mayReadPosition(io, quiet), true);
    assert.equal(asked.times, 0);
  }
});

test('a place that comes by itself never asks, whatever the phone answers', async () => {
  for (const [now, may] of [[APPROXIMATE, true], [{ granted: false }, false], [{ granted: false, canAskAgain: false }, false], ['fails', false]] as const) {
    const { io, asked } = askIO(now, PRECISE);
    assert.equal(await mayReadPosition(io, true), may);
    assert.equal(asked.times, 0);
  }
});

test('a tap asks where the answer can still change: not allowed yet, or only the approximate location', async () => {
  for (const now of [{ granted: false }, APPROXIMATE, 'fails'] as const) {
    const { io, asked } = askIO(now, PRECISE);
    assert.equal(await mayReadPosition(io, false), true);
    assert.equal(asked.times, 1);
  }
  const no = askIO({ granted: false });
  assert.equal(await mayReadPosition(no.io, false), false, 'a no stays a no');
  const rough = askIO(APPROXIMATE);
  assert.equal(await mayReadPosition(rough.io, false), true, 'kept approximate: the place still gets its name');
});
