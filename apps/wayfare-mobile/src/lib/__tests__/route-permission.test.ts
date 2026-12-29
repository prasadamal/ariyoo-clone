/**
 * The app's own start of a route and of live location on a stand-in phone that answers the question for the location as
 * people do. Until 27 December 2026 a route started with "Approximate" too: it said "Recording" and stayed empty.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

const phone = { settings: new Map<string, string>(), granted: true, accuracy: 'fine', service: null as string | null, links: 0 };
const answer = async () => {
  if (!phone.granted) return { granted: false, canAskAgain: true, android: { accuracy: 'none' } };
  return { granted: true, canAskAgain: true, android: { accuracy: phone.accuracy } };
};
/** What the app keeps on the phone about the route and the live link. */
const kept = () => require('../locationState') as typeof import('../locationState');
const standIns: Record<string, unknown> = {
  'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
  'expo-task-manager': { defineTask() {} },
  'expo-location': {
    Accuracy: { Balanced: 3, High: 4 },
    ActivityType: { Fitness: 3 },
    requestForegroundPermissionsAsync: answer,
    getForegroundPermissionsAsync: answer,
    hasStartedLocationUpdatesAsync: async () => phone.service != null,
    startLocationUpdatesAsync: async (_task: string, o: { foregroundService: { notificationBody: string } }) => {
      if (!phone.granted) throw new Error('Not authorized to use location services');
      phone.service = o.foregroundService.notificationBody;
    },
    stopLocationUpdatesAsync: async () => { phone.service = null; },
  },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (k: string) => phone.settings.get(k) ?? null,
      setItem: async (k: string, v: string) => void phone.settings.set(k, v),
      removeItem: async (k: string) => void phone.settings.delete(k),
    },
  },
  './localDb': {},
  './journeyActivity': { syncJourneyActivity: async () => undefined, refreshJourneyActivity: async () => undefined },
  './position': { freshPosition: async () => ({ coords: { latitude: 9.97, longitude: 76.24, accuracy: 2000 } }) },
  './liveShare': {
    keepEndingStoppedLink() {},
    createLiveShare: async () => {
      phone.links++;
      const state = { id: 'link', expiresAt: new Date(Date.now() + 3600e3).toISOString(), label: null };
      await kept().setLiveShareState(state as Parameters<ReturnType<typeof kept>['setLiveShareState']>[0]);
      return state;
    },
  },
};
const own = ['../locationTask', '../locationState'].map(m => require.resolve(m));

/** A phone just switched on, with the app's own location code loaded afresh. */
const onAPhone = (then: (app: typeof import('../locationTask')) => Promise<void>) => async () => {
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  Object.assign(phone, { settings: new Map(), granted: true, accuracy: 'fine', service: null, links: 0 });
  for (const m of own) delete require.cache[m];
  try {
    const app = require('../locationTask') as typeof import('../locationTask');
    await then(app);
    // Nothing on any more: the alarm for the end of a live link would keep the tests waiting for an hour.
    await kept().setLiveShareState(null);
    await app.stopTripTracking();
  } finally {
    for (const m of own) delete require.cache[m];
    loader._load = realLoad;
  }
};

test('answered with Approximate, no route says it records; asked again and changed to Precise, it does', onAPhone(async app => {
  phone.accuracy = 'coarse';
  await assert.rejects(app.startTripTracking('trip', 'precise'), /approximate location is too rough/);
  assert.equal(phone.service, null);
  assert.equal(await app.getActiveTrackingTripId(), null);
  phone.accuracy = 'fine';
  await app.startTripTracking('trip', 'precise');
  assert.equal(phone.service, 'Recording your trip route');
  assert.equal(await app.getActiveTrackingTripId(), 'trip');
}));

test('changed to Approximate in the settings while a route records: on open the route stops, and says so', onAPhone(async app => {
  await app.startTripTracking('trip');
  phone.accuracy = 'coarse';
  assert.equal(await app.resumeLocationUpdates(), 'route-stopped');
  assert.equal(phone.service, null);
  assert.equal(await app.getActiveTrackingTripId(), null);
}));

test('taken back altogether: the route stops, and a live link alone is not called a route', onAPhone(async app => {
  await app.startTripTracking('trip');
  phone.granted = false;
  assert.equal(await app.resumeLocationUpdates(), 'route-stopped');
  assert.equal(await app.getActiveTrackingTripId(), null);
  phone.granted = true;
  await app.startLiveSharing(1, null);
  phone.granted = false;
  assert.equal(await app.resumeLocationUpdates(), 'live-paused');
}));

test('a live link starts with the approximate location, and goes on with it', onAPhone(async app => {
  phone.accuracy = 'coarse';
  await app.startLiveSharing(1, null);
  assert.deepEqual([phone.links, phone.service], [1, 'Sharing your live location']);
  assert.equal(await app.resumeLocationUpdates(), 'resumed');
  assert.equal(phone.service, 'Sharing your live location');
}));
