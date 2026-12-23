import assert from 'node:assert/strict';
import Module from 'node:module';
import { after, beforeEach, test } from 'node:test';

// The phone's own parts, played by stand-ins: small storage, the app icon's shortcuts, the home-screen widgets.
const phone = { os: 'android', stored: new Map<string, string>(), shortcuts: [] as string[], widget: '', widgetDrawn: 0, storageFails: false };
const standIns: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (k: string) => phone.stored.get(k) ?? null,
      setItem: async (k: string, v: string) => {
        if (phone.storageFails) throw new Error('storage is full');
        phone.stored.set(k, v);
      },
    },
  },
  'expo-crypto': { randomUUID: () => globalThis.crypto.randomUUID() },
  'expo-quick-actions': { setItems: async (items: { params: { href: string } }[]) => { phone.shortcuts = items.map(i => i.params.href); } },
  'react-native': { Platform: { get OS() { return phone.os; } } },
  '../widgets/widgetStore': {
    redrawHomeWidgets: async () => {
      phone.widget = widgetLink('record', { mark: await currentMark() });
      phone.widgetDrawn++;
    },
  },
};
type Loader = { _load: (name: string, ...rest: unknown[]) => unknown };
const loader = Module as unknown as Loader;
const realLoad = loader._load;
loader._load = (name, ...rest) => (name in standIns ? standIns[name] : realLoad.call(loader, name, ...rest));
after(() => { loader._load = realLoad; });

const { currentMark } = require('../launchMark') as typeof import('../launchMark');
const { putOutShortcuts, takeLaunch } = require('../appShortcuts') as typeof import('../appShortcuts');
const { firstOpening } = require('../openedNotification') as typeof import('../openedNotification');
const { widgetLink } = require('../../widgets/widgetView') as typeof import('../../widgets/widgetView');

const markIn = (link: string) => /[?&]k=([^&]+)/.exec(link)?.[1];
const recordShortcut = () => phone.shortcuts.find(h => h.startsWith('/quick/record')) ?? '';

beforeEach(() => {
  Object.assign(phone, { os: 'android', stored: new Map(), shortcuts: [], widget: '', widgetDrawn: 0, storageFails: false });
});

test('a tap on a shortcut counts once; handed over again after Android closed the app, it is an old one', async () => {
  await putOutShortcuts();
  const tapped = markIn(recordShortcut());
  assert.ok(tapped);
  assert.equal(await takeLaunch(tapped), 'new');
  // Android closed the app; the icon opens it again and hands over the same tap to a new run of it.
  delete require.cache[require.resolve('../appShortcuts')];
  const again = require('../appShortcuts') as typeof import('../appShortcuts');
  await again.putOutShortcuts();
  assert.equal(await again.takeLaunch(tapped), 'old');
  assert.equal(await again.takeLaunch(tapped), 'old', 'every time after that too');
  // The next real tap works again.
  const next = markIn(recordShortcut());
  assert.notEqual(next, tapped);
  assert.equal(await takeLaunch(next), 'new');
});

test('a double tap counts as one tap, and is not mistaken for an old one', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  await putOutShortcuts();
  const tapped = markIn(phone.widget);
  assert.equal(await takeLaunch(tapped), 'new');
  t.mock.timers.setTime(1_000_400);
  assert.equal(await takeLaunch(tapped), 'again');
  // Someone who keeps tapping gets nothing new either...
  t.mock.timers.setTime(1_002_000);
  assert.equal(await takeLaunch(tapped), 'again');
  // ...but Android handing it over later is an old tap, also while this run of the app lasts.
  t.mock.timers.setTime(1_020_000);
  assert.equal(await takeLaunch(tapped), 'old');
  assert.equal(await takeLaunch(markIn(phone.widget)), 'new');
});

test('the widget gets the mark at the first start, and a new one as soon as it is used', async () => {
  await putOutShortcuts();
  assert.equal(markIn(phone.widget), markIn(recordShortcut()));
  const tapped = markIn(phone.widget);
  assert.equal(await takeLaunch(tapped), 'new');
  await putOutShortcuts();
  assert.notEqual(markIn(phone.widget), tapped);
  assert.equal(await takeLaunch(markIn(phone.widget)), 'new');
});

test('an ordinary start keeps the mark and leaves the widget as it is', async () => {
  await putOutShortcuts();
  const mark = await currentMark();
  await putOutShortcuts();
  assert.equal(await currentMark(), mark);
  assert.equal(phone.widgetDrawn, 1);
});

test('a start and a tap at the same moment end with one mark, everywhere', async () => {
  await putOutShortcuts();
  const tapped = markIn(recordShortcut());
  const [, launch] = await Promise.all([putOutShortcuts(), takeLaunch(tapped), putOutShortcuts()]);
  assert.equal(launch, 'new');
  await putOutShortcuts();
  assert.equal(markIn(recordShortcut()), await currentMark());
  assert.equal(markIn(phone.widget), await currentMark());
});

test('a link without a mark, or a phone that cannot store one, never counts as a fresh tap', async () => {
  await putOutShortcuts();
  assert.equal(await takeLaunch(undefined), 'unknown');
  phone.storageFails = true;
  assert.equal(await takeLaunch(markIn(recordShortcut())), 'unknown');
});

test('iPhone: shortcuts without marks, and every tap is new', async () => {
  phone.os = 'ios';
  await putOutShortcuts();
  assert.deepEqual(phone.shortcuts, ['/quick/moment', '/quick/journey', '/quick/record', '/quick/notes']);
  assert.equal(await takeLaunch(undefined), 'new');
});

test('a notification opens its page once, however often Android hands it over', async () => {
  const tapped = (identifier: string, date: number) => ({ notification: { date, request: { identifier } } });
  assert.deepEqual(await Promise.all([firstOpening(tapped('m1', 100)), firstOpening(tapped('m1', 100))]), [true, false], 'the same tap, twice at start-up');
  assert.equal(await firstOpening(tapped('packing', 200)), true);
  assert.equal(await firstOpening(tapped('packing', 300)), true, "tomorrow's reminder has the same number");
  // A new run of the app: only what the phone stored is left.
  delete require.cache[require.resolve('../openedNotification')];
  const again = require('../openedNotification') as typeof import('../openedNotification');
  assert.equal(await again.firstOpening(tapped('m1', 100)), false, 'the one that opened the app, though others came after it');
  assert.equal(await again.firstOpening(tapped('packing', 300)), false);
  assert.equal(await again.firstOpening(tapped('m2', 400)), true);
});
