/**
 * Every letter typed in a panel or a question arrives (src/ui/typedText.ts). Here real React and the real portal the panels
 * are drawn through; only the text box itself is a stand-in, with React Native's own rule for keeping box and screen alike.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mock, test } from 'node:test';
import { act, createElement, useLayoutEffect, useState, type ReactNode } from 'react';
import { cleanAmountInput } from '../momentMoney';
import { typeTime } from '../timeInput';
import { ANSWER_MS, useTypedText } from '../../ui/typedText';

type BoxProps = { value?: string; onChangeText?: (text: string) => void };

/** The box on the phone: what it shows, how often it changed, and every text the app put into it from outside. */
const box = { shows: '', changes: 0, putBack: [] as string[], tell: (_text: string, _change: number) => {} };

/** React Native 0.86, Libraries/Components/TextInput/TextInput.js: _onChange and useTextInputStateSynchronization. */
function PlainBox({ value, onChangeText }: BoxProps) {
  const [lastNativeText, setLastNativeText] = useState(value);
  const [eventCount, setEventCount] = useState(0);
  useLayoutEffect(() => {
    if (lastNativeText === value || typeof value !== 'string') return;
    setLastNativeText(value);
    box.putBack.push(value);
    if (eventCount >= box.changes) box.shows = value;
  }, [eventCount, value, lastNativeText]);
  box.tell = (text, change) => {
    onChangeText?.(text);
    setLastNativeText(text);
    setEventCount(change);
  };
  return null;
}
const OwnBox = (props: BoxProps) => createElement(PlainBox, useTypedText(props.value, props.onChangeText));

/** One key pressed: the box changes at once, and the app hears of it. */
async function press(letter: string) {
  box.shows += letter;
  box.changes += 1;
  const { shows, changes } = box;
  await act(async () => box.tell(shows, changes));
}

let setScreen: (text: string) => void = () => {};
/** A screen with one text box, on the page itself or in a panel. What was typed goes through `takes`, as in an amount or a time. */
async function open(Box: (props: BoxProps) => ReactNode, where: 'panel' | 'page', takes: (text: string) => string = t => t) {
  const { Portal, PortalProvider } = require('@gorhom/portal') as Record<string, (p: { children?: ReactNode }) => ReactNode>;
  const { createRoot } = require('react-dom/client') as { createRoot(at: unknown): { render(what: ReactNode): void; unmount(): void } };
  function Screen() {
    const [text, setText] = useState('');
    setScreen = setText;
    const field = createElement(Box, { value: text, onChangeText: t => setText(takes(t)) });
    return where === 'panel' ? createElement(Portal, null, field) : field;
  }
  Object.assign(box, { shows: '', changes: 0, putBack: [] });
  // Nothing here draws anything, so React only needs a place to hang it on.
  const page = { addEventListener() {}, defaultView: { document: {}, HTMLIFrameElement: class {} } };
  const root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, addEventListener() {} });
  await act(async () => root.render(createElement(PortalProvider, null, createElement(Screen))));
  close = async () => act(async () => root.unmount());
}
let close = async () => {};
const wait = (ms: number) => act(async () => mock.timers.tick(ms));

/** React and a clock of our own, only while this test runs: every other test sees the real ones. */
const onAPhone = (then: () => Promise<void>) => async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: {} });
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await then();
    await close();
  } finally {
    mock.timers.reset();
    for (const name of ['IS_REACT_ACT_ENVIRONMENT', 'window']) delete (globalThis as Record<string, unknown>)[name];
  }
};

test('typing in a panel: the app never puts another text into the box', onAPhone(async () => {
  await open(OwnBox, 'panel');
  for (const letter of 'Parking') await press(letter);
  await wait(1000);
  assert.deepEqual(box.putBack, []);
  assert.equal(box.shows, 'Parking');
}));

test('why it needs that: a plain box in a panel is put back at every letter, one on a page is not', onAPhone(async () => {
  await open(PlainBox, 'panel');
  for (const letter of 'Pa') await press(letter);
  assert.deepEqual(box.putBack, ['', 'P', 'P', 'Pa']);
  await close();
  await open(PlainBox, 'page');
  for (const letter of 'Pa') await press(letter);
  assert.deepEqual(box.putBack, []);
}));

test('what the screen makes of it still counts: a colon in a time, a minus sign refused, a title emptied', onAPhone(async () => {
  await open(OwnBox, 'panel', typeTime);
  for (const digit of '1805') await press(digit);
  assert.equal(box.shows, '18:05');
  await close();

  await open(OwnBox, 'panel', t => cleanAmountInput(t, '.'));
  for (const key of '12-') await press(key);
  await wait(ANSWER_MS);
  assert.equal(box.shows, '12');
  for (const key of '.5') await press(key);
  await wait(1000);
  assert.equal(box.shows, '12.5');

  await act(async () => setScreen(''));
  assert.equal(box.shows, '');
  await press('7');
  await wait(1000);
  assert.equal(box.shows, '7');
}));

test('a phone that is busy for longer: the screen answers late, and the box is not put back to the text before', onAPhone(async () => {
  // The drawing that waits (here: what the panel is told) and, behind all of it, what may run once nothing is left to do.
  const drawing: (() => void)[] = [];
  const atRest = new Map<number, () => void>();
  let number = 0;
  Object.assign(globalThis, {
    requestIdleCallback: (then: () => void) => (atRest.set(++number, then), number),
    cancelIdleCallback: (id: number) => atRest.delete(id),
  });
  const draw = () => act(async () => drawing.splice(0).forEach(d => d()));
  const rest = () => act(async () => [...atRest].forEach(([id, then]) => atRest.delete(id) && then()));
  try {
    const { createRoot } = require('react-dom/client') as { createRoot(at: unknown): { render(what: ReactNode): void; unmount(): void } };
    function BusyPanel() {
      const [told, setTold] = useState('');
      return createElement(OwnBox, { value: told, onChangeText: t => drawing.push(() => setTold(cleanAmountInput(t, '.'))) });
    }
    Object.assign(box, { shows: '', changes: 0, putBack: [] });
    const page = { addEventListener() {}, defaultView: { document: {}, HTMLIFrameElement: class {} } };
    const root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, addEventListener() {} });
    await act(async () => root.render(createElement(BusyPanel)));
    close = async () => act(async () => root.unmount());

    for (const key of '125') {
      await press(key);
      await wait(ANSWER_MS * 5); // the time is long up, and the answer still waits to be drawn
      await draw();
      await rest();
    }
    assert.deepEqual(box.putBack, []);
    assert.equal(box.shows, '125');

    // A sign the screen refuses goes, once the app has nothing left to do. What was typed on by then stays.
    await press('-');
    await wait(ANSWER_MS);
    await draw();
    await rest();
    assert.equal(box.shows, '125');
  } finally {
    for (const name of ['requestIdleCallback', 'cancelIdleCallback']) delete (globalThis as Record<string, unknown>)[name];
  }
}));

test('every text box in a panel or a question is one that keeps what is typed', () => {
  const root = path.resolve(__dirname, '../../..');
  const plain: string[] = [];
  const look = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) look(file);
      else if (entry.name.endsWith('.tsx')) {
        const code = fs.readFileSync(file, 'utf8');
        for (const [, , inside] of code.matchAll(/<(Sheet|Dialog|Portal)\b(?!\.)([\s\S]*?)<\/\1>/g)) {
          if (/<(RN|Paper)?TextInput[\s/>]/.test(inside)) plain.push(path.relative(root, file));
        }
      }
    }
  };
  for (const dir of ['app', 'src']) look(path.join(root, dir));
  assert.deepEqual(plain, []);
});
