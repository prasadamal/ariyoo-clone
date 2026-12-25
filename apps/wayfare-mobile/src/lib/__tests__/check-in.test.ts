import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

/** The check-in timer on a stand-in phone: what is saved, and the reminders that would still ring. */
function phone(failOn?: string) {
  const stored = new Map<string, string>();
  const ringing = new Map<string, string>();
  let made = 0;
  const pause = () => new Promise(resolve => setImmediate(resolve));
  const standIns: Record<string, unknown> = {
    'react-native': { Linking: {}, Platform: { OS: 'android' } },
    'expo-sms': {},
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (k: string) => (await pause(), stored.get(k) ?? null),
        setItem: async (k: string, v: string) => (await pause(), void stored.set(k, v)),
        removeItem: async (k: string) => (await pause(), void stored.delete(k)),
        multiRemove: async (keys: string[]) => (await pause(), keys.forEach(k => stored.delete(k))),
      },
    },
    './notifications': {
      scheduleLocal: async ({ title }: { title: string }) => {
        await pause();
        if (title === failOn) throw new Error('The phone refused.');
        const id = `reminder-${++made}`;
        ringing.set(id, title);
        return id;
      },
      cancelLocal: async (id: string) => (await pause(), void ringing.delete(id)),
    },
    './openLink': {},
  };
  // Only while it loads: every other test sees the real modules.
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  const own = require.resolve('../safety');
  delete require.cache[own];
  try {
    return { safety: require('../safety') as typeof import('../safety'), titles: () => [...ringing.values()], stored };
  } finally {
    loader._load = realLoad;
    delete require.cache[own];
  }
}

test('two quick taps leave one check-in, and "I\'m safe" silences all of it', async () => {
  const { safety, titles } = phone();
  await Promise.all([safety.startCheckIn(60, 'Trek'), safety.startCheckIn(180, 'Trek')]);
  assert.deepEqual(titles(), ['Time to check in', 'Overdue check-in']);
  const saved = await safety.getCheckIn();
  const minutes = (Date.parse(saved!.dueAt) - Date.now()) / 60_000;
  assert.ok(minutes > 179 && minutes <= 180, `the last choice counts, not ${minutes} minutes`);

  await safety.cancelCheckIn();
  assert.deepEqual(titles(), [], 'nobody hears "Overdue check-in" after checking in');
  assert.equal(await safety.getCheckIn(), null);
});

test('checking in while the timer is still being set cancels that timer too', async () => {
  const { safety, titles } = phone();
  await Promise.all([safety.startCheckIn(60, null), safety.cancelCheckIn()]);
  assert.deepEqual(titles(), []);
  assert.equal(await safety.getCheckIn(), null);
});

test('a timer that could not be set in full leaves nothing behind, and the next one works', async () => {
  const { safety, titles } = phone('Overdue check-in');
  await assert.rejects(safety.startCheckIn(60, null), /The phone refused/);
  assert.deepEqual(titles(), [], 'no reminder for a check-in the app does not show');
  assert.equal(await safety.getCheckIn(), null);
  await assert.rejects(safety.startCheckIn(60, null), /The phone refused/);
  await safety.clearSafetyData();
  assert.deepEqual(titles(), []);
});
