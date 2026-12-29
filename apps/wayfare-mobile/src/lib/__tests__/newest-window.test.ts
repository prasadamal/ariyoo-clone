/**
 * One Wayfare at a time (src/lib/newestWindow.tsx). Real React and expo-router's own list of page changes; the windows and
 * React Native are stand-ins.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';
import { createContext, createElement, useEffect, useRef, useState, type ComponentType, type PropsWithChildren, type ReactNode } from 'react';

type Provider = (app?: unknown) => ComponentType<PropsWithChildren> | null;
const phone = { os: 'android', provider: undefined as Provider | undefined };
const RootTagContext = createContext(0);
const reactNative = { Platform: { get OS() { return phone.os; } }, RootTagContext, AppRegistry: { setWrapperComponentProvider: (p: Provider) => { phone.provider = p; } } };
type Queue = { add(change: unknown): void; subscribe(changed: () => void): () => void };
const loader = Module as unknown as { _load: (name: string, ...rest: unknown[]) => unknown };
const realLoad = loader._load;
let pageChanges: { routingQueue: Queue };
loader._load = (name, ...rest) => {
  if (name === 'react-native') return reactNative;
  if (name === './getNavigationAction' || name === './global-state/router') return {};
  if (name === './global-state/routing') return pageChanges;
  return realLoad(name, ...rest);
};
const { NewestWindow, oneWindowAtATime } = require('../newestWindow') as typeof import('../newestWindow');
pageChanges = require('expo-router/build/global-state/routingQueue');
const { useImperativeApiEmitter } = require('expo-router/build/imperative-api') as { useImperativeApiEmitter(container: unknown): void };
loader._load = realLoad;

const { createRoot } = require('react-dom/client') as { createRoot(at: unknown): { render(what: ReactNode): void; unmount(): void } };
/** React does its work in its own time, as on a phone: which window gets a page change depends on that. */
const settled = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setImmediate(done)); };
/** What React and the app look for, only while one of these tests runs: every other test sees the real ones. */
const onAPhone = (then: () => Promise<void>, developing = false) => async () => {
  const real = globalThis as Record<string, unknown>, before = { ...real };
  Object.assign(globalThis, { window: {}, __DEV__: developing });
  const opened: { unmount(): void }[] = [];
  open = async (number, Wrapper) => {
    // Nothing here draws anything, so React only needs a place to hang it on.
    const page = { addEventListener() {}, defaultView: { document: {}, HTMLIFrameElement: class {} } };
    const root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, addEventListener() {} });
    opened.push(root);
    const app = createElement(App, { window: number });
    root.render(createElement(RootTagContext.Provider, { value: number }, Wrapper ? createElement(Wrapper, null, app) : app));
    await settled();
  };
  went = [];
  try {
    await then();
  } finally {
    for (const window of opened) window.unmount();
    await settled();
    for (const name of ['window', '__DEV__']) {
      if (name in before) real[name] = before[name];
      else delete real[name];
    }
  }
};
let open: (number: number, Wrapper: ComponentType<PropsWithChildren> | null) => Promise<void>;

/** The windows whose app runs, and where each page change went. */
const running = new Set<number>();
let went: { window: number; to: unknown }[] = [];
/** Wayfare, as far as it matters here: a page frame that takes page changes, and a first page that sends people on once it knows who they are. */
function App({ window }: { window: number }) {
  useImperativeApiEmitter(useRef({ dispatch: (to: unknown) => went.push({ window, to }) }));
  useEffect(() => {
    running.add(window);
    return () => { running.delete(window); };
  }, [window]);
  return createElement(FirstPage, { window });
}
function FirstPage({ window }: { window: number }) {
  const [known, setKnown] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => setKnown(true)); }, []);
  useEffect(() => {
    if (known) pageChanges.routingQueue.add({ type: 'REPLACE', from: window });
  }, [known, window]);
  return null;
}
const firstPageOf = (window: number) => went.filter(change => (change.to as { from: number }).from === window).map(change => change.window);

test('why it is needed: a window that is never ended takes the page changes of the one on the screen', onAPhone(async () => {
  await open(1, null);
  await open(11, null);
  assert.deepEqual([...running], [1, 11]);
  assert.deepEqual(firstPageOf(11), [1]);
}));

test('the app ends in an older window as soon as a newer one is there, and the newer one gets its own page changes', onAPhone(async () => {
  await open(21, NewestWindow);
  assert.deepEqual([...running], [21]);
  for (const next of [31, 41]) {
    await open(next, NewestWindow);
    assert.deepEqual([...running], [next]);
    assert.deepEqual(firstPageOf(next), [next]);
  }
  // An older one that starts late does not start the app.
  await open(35, NewestWindow);
  assert.deepEqual([...running], [41]);
}));

test('every window of the app gets it; the page that sets up a home-screen widget does not', onAPhone(async () => {
  oneWindowAtATime();
  assert.equal(phone.provider?.({ rootTag: 1, initialProps: {} }), NewestWindow);
  assert.equal(phone.provider?.({ rootTag: 1 }), NewestWindow);
  assert.equal(phone.provider?.({ rootTag: 11, initialProps: { widgetInfo: { widgetName: 'WayfareTrip' } } }), null);
}));

test('nothing is wrapped on an iPhone', onAPhone(async () => {
  Object.assign(phone, { os: 'ios', provider: undefined });
  oneWindowAtATime();
  assert.equal(phone.provider, undefined);
}));

test('nothing is wrapped while developing', onAPhone(async () => {
  Object.assign(phone, { os: 'android', provider: undefined });
  oneWindowAtATime();
  assert.equal(phone.provider, undefined);
}, true));
