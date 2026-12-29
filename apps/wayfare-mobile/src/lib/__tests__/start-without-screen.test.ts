/**
 * Android starts Wayfare without any screen: for a new position, when it had ended the app during a route, and for the
 * home-screen widgets. Here the app's own start file does that on a stand-in phone, and no screen's file is ever loaded.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';
import { openDatabaseAsync } from './standInSqlite';

type Position = { latitude: number; longitude: number };
const phone = {
  os: 'android',
  settings: new Map<string, string>(),
  /** What the app told the phone to call, by name. */
  tasks: new Map<string, (body: unknown) => Promise<unknown>>(),
  /** The positions that went to the live link. */
  sent: [] as Position[],
};
const standIns: Record<string, unknown> = {
  'react-native': { Platform: { get OS() { return phone.os; } }, AppState: { currentState: 'background', addEventListener: () => ({ remove() {} }) } },
  'react-native-android-widget': { registerWidgetTaskHandler() {}, registerWidgetConfigurationScreen() {} },
  './src/widgets/taskHandler': {},
  './src/widgets/ConfigScreen': {},
  './src/web/start': { startInBrowser() {} },
  'expo-router/entry': {},
  'expo-task-manager': { defineTask: (name: string, run: (body: unknown) => Promise<unknown>) => void phone.tasks.set(name, run) },
  'expo-location': { hasStartedLocationUpdatesAsync: async () => true },
  'expo-crypto': { randomUUID: () => crypto.randomUUID() },
  'expo-file-system/legacy': { documentDirectory: 'file:///phone/', getInfoAsync: async () => ({ exists: false }), readDirectoryAsync: async () => [], deleteAsync: async () => undefined },
  'expo-sqlite': { openDatabaseAsync },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (k: string) => phone.settings.get(k) ?? null,
      setItem: async (k: string, v: string) => void phone.settings.set(k, v),
      removeItem: async (k: string) => void phone.settings.delete(k),
    },
  },
  './liveShare': { pushLiveLocation: async (p: Position) => void phone.sent.push(p) },
  './journeyActivity': {},
};
const START = require.resolve('../../../index.js');
const own = [START, ...['../positionTask', '../locationTask', '../localDb', '../locationState'].map(m => require.resolve(m))];
const forget = () => { for (const m of own) delete require.cache[m]; };
const loaded = (m: string) => require.resolve(m) in require.cache;

/** A phone on which Android starts the app: its start file runs, and nothing asks for a screen. */
const startedOn = (os: string, settings: Record<string, string>, then: () => unknown) => async () => {
  // Only while this test runs: every other test sees the real modules.
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  Object.assign(phone, { os, settings: new Map(Object.entries(settings)), tasks: new Map(), sent: [] });
  forget();
  try {
    require(START);
    await then();
  } finally {
    forget();
    loader._load = realLoad;
  }
};

test('started without a screen for a new position, Wayfare saves it and sends it to the live link', startedOn('android', { wayfare_tracking_trip_v1: 'trip' }, async () => {
  const take = phone.tasks.get('wayfare-trip-tracking');
  assert.ok(take, 'the phone finds the task');
  const diary = require('../localDb') as typeof import('../localDb');
  await diary.upsertTrip({ id: 'trip', title: 'Munnar', status: 'active', visibility: 'private', trip_type: 'solo', currency: 'INR', open_to_meet: 0, sync_status: 'pending', updated_at: '2026-12-27T09:00:00.000Z' } as Parameters<typeof diary.upsertTrip>[0]);
  const at = Date.parse('2026-12-27T09:30:00.000Z');
  await take({ data: { locations: [{ timestamp: at, coords: { latitude: 10.09, longitude: 77.06, altitude: 1500, accuracy: 6 } }] }, error: null });
  const route = await diary.listTrackPoints('trip');
  assert.deepEqual(route.map(p => [p.recorded_at, p.latitude, p.longitude]), [['2026-12-27T09:30:00.000Z', 10.09, 77.06]]);
  // Android said 1,500 m, counted from its globe; the sea lies 95 m below that there (seaLevel.ts).
  assert.ok(Math.abs(route[0].altitude_m! - 1595) < 3, `${route[0].altitude_m} m`);
  assert.deepEqual(phone.sent, [{ latitude: 10.09, longitude: 77.06, accuracy: 6 }]);
}));

test('a start for a home-screen widget loads neither the diary nor the server for it', startedOn('android', {}, () => {
  assert.ok(phone.tasks.has('wayfare-trip-tracking'));
  assert.ok(!loaded('../locationTask') && !loaded('../localDb'));
}));

test('in a browser new positions go the same way while Wayfare is open, and nothing else is loaded for it', startedOn('web', {}, () => {
  assert.deepEqual([...phone.tasks.keys()], ['wayfare-trip-tracking']);
  assert.ok(!loaded('../locationTask') && !loaded('../localDb'));
}));
