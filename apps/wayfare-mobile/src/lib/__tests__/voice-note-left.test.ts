/**
 * A voice note and the phone's screen, with real React on a stand-in phone. A phone lets Wayfare listen only while it is on
 * the screen. Until 27 December 2026 the screen went dark by itself while somebody spoke and the voice note quietly had a
 * hole; left for another app, all of it was gone if Android ended Wayfare meanwhile.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { mock, test } from 'node:test';
import { act, createElement } from 'react';
import type { MomentDraft } from '../momentDraft';
import type { RefObject } from 'react';

const phone = { on: 'active', hear: new Set<(state: string) => void>(), awake: new Set<string>(), storage: new Map<string, string>() };
const goes = (state: string) => act(async () => {
  phone.on = state;
  for (const listener of [...phone.hear]) listener(state);
});
const standIns: Record<string, unknown> = {
  'react-native': {
    Platform: { OS: 'android' },
    AppState: {
      get currentState() { return phone.on; },
      addEventListener: (_: string, listener: (state: string) => void) => {
        phone.hear.add(listener);
        return { remove: () => void phone.hear.delete(listener) };
      },
    },
  },
  'expo-keep-awake': {
    activateKeepAwakeAsync: async (tag: string) => void phone.awake.add(tag),
    deactivateKeepAwake: async (tag: string) => void phone.awake.delete(tag),
  },
  'expo-file-system/legacy': { getInfoAsync: async () => ({ exists: true }) },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (k: string) => phone.storage.get(k) ?? null,
      setItem: async (k: string, v: string) => void phone.storage.set(k, v),
      removeItem: async (k: string) => void phone.storage.delete(k),
      getAllKeys: async () => [...phone.storage.keys()],
    },
  },
  './photoPicker': { latePhotos: async () => [], goodClips: async (picked: unknown[]) => picked },
};
const own = ['../../ui/useScreenOn', '../../features/trip/useLeftWhileRecording', '../../features/trip/useKeptMoment', '../momentDraftStore'].map(m => require.resolve(m));

/** A phone just switched on, with real React and a clock that stands still. */
const onAPhone = (then: () => Promise<void>) => async () => {
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  Object.assign(phone, { on: 'active', hear: new Set(), awake: new Set(), storage: new Map() });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: {} });
  for (const m of own) delete require.cache[m];
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await then();
  } finally {
    mock.timers.reset();
    for (const m of own) delete require.cache[m];
    for (const name of ['IS_REACT_ACT_ENVIRONMENT', 'window']) delete (globalThis as Record<string, unknown>)[name];
    loader._load = realLoad;
  }
};

/** A page that does nothing but call `hook`. */
function page<P>(hook: (props: P) => void) {
  const { createRoot } = require('react-dom/client') as { createRoot(at: unknown): { render(what: unknown): void; unmount(): void } };
  // Nothing here draws anything, so React only needs a place to hang it on.
  const at = { addEventListener() {}, defaultView: { document: {}, HTMLIFrameElement: class {} } };
  const root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: at, addEventListener() {} });
  const Page = (props: { now: P }) => { hook(props.now); return null; };
  return { show: (now: P) => act(async () => root.render(createElement(Page, { now }))), close: () => act(async () => root.unmount()) };
}

test('the screen stays on while a voice note records or plays, and no longer', onAPhone(async () => {
  const { useScreenOn } = require('../../ui/useScreenOn') as typeof import('../../ui/useScreenOn');
  const journal = page((on: boolean) => useScreenOn(on, 'voice-note'));
  await journal.show(false);
  assert.deepEqual([...phone.awake], []);
  await journal.show(true);
  assert.deepEqual([...phone.awake], ['voice-note']);
  await journal.show(false);
  assert.deepEqual([...phone.awake], []);
  await journal.show(true);
  await journal.close();
  assert.deepEqual([...phone.awake], []);
}));

test('left while a voice note records: it is stopped at once, and back in the app that is said once', onAPhone(async () => {
  const { useLeftWhileRecording } = require('../../features/trip/useLeftWhileRecording') as typeof import('../../features/trip/useLeftWhileRecording');
  const told: boolean[] = [];
  let stops = 0;
  let finish: (kept: boolean | undefined) => void = () => {};
  const stop = () => new Promise<boolean | undefined>(resolve => { stops++; finish = resolve; });
  const journal = page((recording: boolean) => useLeftWhileRecording(recording, stop, kept => told.push(kept)));

  await journal.show(false);
  await goes('background');
  await goes('active');
  assert.deepEqual([stops, told], [0, []]);

  await journal.show(true);
  await goes('background');
  assert.equal(stops, 1);
  await act(async () => finish(true));
  assert.deepEqual(told, []);
  await journal.show(false);
  await goes('active');
  await goes('background');
  await goes('active');
  assert.deepEqual([stops, told], [1, [true]]);

  // Back before it had stopped, and one that couldn't be kept: the message waits, and tells the truth.
  await journal.show(true);
  await goes('background');
  await goes('active');
  assert.deepEqual(told, [true]);
  await act(async () => finish(false));
  assert.deepEqual(told, [true, false]);

  // Its button was tapped just before: nothing was left to stop, so nothing is said.
  await goes('background');
  await act(async () => finish(undefined));
  await goes('active');
  assert.deepEqual(told, [true, false]);
  await journal.close();
}));

test('a voice note that arrives in the moment while Wayfare is off the screen is on the phone at once, without any timer', onAPhone(async () => {
  const { useKeptMoment } = require('../../features/trip/useKeptMoment') as typeof import('../../features/trip/useKeptMoment');
  const attempt = { current: null } as unknown as RefObject<MomentDraft['attempt']>;
  const box = { text: '', mood: '', photos: [], money: null, voices: [] as MomentDraft['voices'], place: null, usePhotoTime: true, chosenWhen: null, useNow: false, picking: null };
  type Now = { draft: Parameters<typeof useKeptMoment>[1]['draft']; empty: boolean };
  const journal = page(({ draft, empty }: Now) => void useKeptMoment('trip', { draft, empty, active: true, attempt, say: () => undefined, onBack: () => {} }));
  const kept = () => (JSON.parse(phone.storage.get('wayfare_moment_draft_v1_trip') ?? 'null') as MomentDraft | null)?.voices.map(v => v.uri);

  await journal.show({ draft: box, empty: true });
  await goes('background');
  await journal.show({ draft: { ...box, voices: [{ id: 'one', uri: 'file:///one.m4a' }] }, empty: false });
  assert.deepEqual(kept(), ['file:///one.m4a']);

  // On the screen it still waits for a pause in the typing.
  await goes('active');
  await journal.show({ draft: { ...box, voices: [{ id: 'one', uri: 'file:///one.m4a' }, { id: 'two', uri: 'file:///two.m4a' }] }, empty: false });
  assert.deepEqual(kept(), ['file:///one.m4a']);
  await act(async () => mock.timers.tick(600));
  assert.deepEqual(kept(), ['file:///one.m4a', 'file:///two.m4a']);
  await journal.close();
}));
