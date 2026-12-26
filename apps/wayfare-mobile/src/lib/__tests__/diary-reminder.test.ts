/** The evening reminder for the diary, on a stand-in phone. */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

const stored = new Map<string, string>();
const phone = { allowed: true, planned: [] as { identifier: string; hour: number }[] };
const standIns: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => stored.get(k) ?? null, setItem: async (k: string, v: string) => void stored.set(k, v), removeItem: async (k: string) => void stored.delete(k) } },
  'expo-notifications': {
    SchedulableTriggerInputTypes: { DAILY: 'daily' },
    getPermissionsAsync: async () => ({ granted: phone.allowed }),
    requestPermissionsAsync: async () => ({ granted: phone.allowed }),
    cancelScheduledNotificationAsync: async (id: string) => { phone.planned = phone.planned.filter(p => p.identifier !== id); },
    scheduleNotificationAsync: async (n: { identifier: string; trigger: { hour: number } }) => { phone.planned.push({ identifier: n.identifier, hour: n.trigger.hour }); },
  },
  './notifications': { configureNotifications: () => undefined },
};
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const realLoad = loader._load;
loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
const { clearDiaryReminder, getDiaryReminder, setDiaryReminder } = require('../diaryReminder') as typeof import('../diaryReminder');
loader._load = realLoad;

const hours = () => phone.planned.map(p => p.hour);

test('a reminder is planned once, moved, and turned off', async () => {
  await setDiaryReminder({ on: true, hour: 21 });
  await setDiaryReminder({ on: true, hour: 20 });
  assert.deepEqual(hours(), [20]);
  assert.deepEqual(await getDiaryReminder(), { on: true, hour: 20 });
  await setDiaryReminder({ on: false, hour: 20 });
  assert.deepEqual(hours(), []);
});

test('notifications refused: the reminder that was set stays, and the switch says the truth', async () => {
  await setDiaryReminder({ on: true, hour: 21 });
  phone.allowed = false;
  await assert.rejects(setDiaryReminder({ on: true, hour: 19 }), /Allow notifications/);
  assert.deepEqual(hours(), [21]);
  assert.deepEqual(await getDiaryReminder(), { on: true, hour: 21 });
  phone.allowed = true;
});

test('journals removed from this phone: no reminder is left behind', async () => {
  await setDiaryReminder({ on: true, hour: 21 });
  await clearDiaryReminder();
  assert.deepEqual(hours(), []);
  assert.equal((await getDiaryReminder()).on, false);
});
