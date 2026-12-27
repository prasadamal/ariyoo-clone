/**
 * The introduction on a phone with very large text (Android's own setting goes up to 200 %), with real React. Until
 * 27 December 2026 the words inside its pictures grew as well and ran out of them, and the heading stood across the picture.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';
import { act, createContext, createElement, Fragment, useContext, type ReactNode } from 'react';

type Props = Record<string, unknown> & { children?: ReactNode };
type Measured = (e: { nativeEvent: { layout: { height: number } } }) => void;

const InPicture = createContext(false);
/** What the phone draws: the scale of every picture, the words, and who wants to know how much room it got. */
let drawn = { scales: [] as number[], inside: [] as Props[], below: [] as Props[], rooms: [] as Measured[], page: (() => {}) as Measured };
const shows = ({ children }: Props) => createElement(Fragment, null, children);
const nothing = () => null;

function View(props: Props) {
  const style = [props.style].flat(3).filter(Boolean) as { transform?: { scale?: number }[] }[];
  const picture = props.importantForAccessibility === 'no-hide-descendants';
  if (picture) drawn.scales.push(style.flatMap(s => s.transform ?? []).find(t => t.scale)!.scale!);
  if (props.accessibilityRole === 'image' && props.onLayout) drawn.rooms.push(props.onLayout as Measured);
  return picture ? createElement(InPicture.Provider, { value: true }, props.children) : createElement(Fragment, null, props.children);
}
function Text(props: Props) {
  (useContext(InPicture) ? drawn.inside : drawn.below).push(props);
  return null;
}
function FlatList({ data, renderItem, onLayout }: Props) {
  drawn.page = onLayout as Measured;
  return createElement(Fragment, null, (data as { key: string }[]).map(item => createElement(Fragment, { key: item.key }, (renderItem as (x: object) => ReactNode)({ item }))));
}

const standIns: Record<string, unknown> = {
  'react-native': {
    View, FlatList, ScrollView: shows, Image: nothing, Pressable: shows,
    Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android },
    StyleSheet: { absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } },
    useWindowDimensions: () => ({ width: 360, height: 800 }),
  },
  'react-native-paper': { Text, Button: nothing },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) },
  'react-native-svg': { __esModule: true, default: nothing, Path: nothing },
  'expo-linear-gradient': { LinearGradient: shows },
  'expo-router': { router: {} },
  'expo-status-bar': { StatusBar: nothing },
  '@expo-google-fonts/kalam': { Kalam_700Bold: 1, useFonts: () => [true] },
  '../src/lib/onboarding': { completeOnboarding: async () => {} },
  '../src/ui/Icon': { Icon: nothing },
  '../src/ui/FromAriyoo': { FromAriyoo: nothing },
};

/** The introduction, on a page this high whose words leave this much room for the three pictures. */
async function introduction(page: number, rooms: number[]) {
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : /\.(png|jpg)$/.test(request) ? 1 : realLoad.call(loader, request, ...rest));
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: {} });
  const file = require.resolve('../../../app/onboarding.tsx');
  try {
    const Introduction = (require(file) as { default: () => ReactNode }).default;
    const { createRoot } = require('react-dom/client') as { createRoot(at: unknown): { render(what: unknown): void; unmount(): void } };
    const at = { addEventListener() {}, defaultView: { document: {}, HTMLIFrameElement: class {} } };
    const root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: at, addEventListener() {} });
    const again = async (change: () => void) => {
      const before = drawn;
      drawn = { scales: [], inside: [], below: [], rooms: [], page: before.page };
      await act(async () => change());
    };
    const height = (h: number) => ({ nativeEvent: { layout: { height: h } } });
    await again(() => root.render(createElement(Introduction)));
    const { rooms: tell, page: tellPage } = drawn;
    await again(() => { tellPage(height(page)); rooms.forEach((h, i) => tell[i]?.(height(h))); });
    const result = drawn;
    await act(async () => root.unmount());
    return result;
  } finally {
    delete require.cache[file];
    for (const name of ['IS_REACT_ACT_ENVIRONMENT', 'window']) delete (globalThis as Record<string, unknown>)[name];
    loader._load = realLoad;
  }
}

const TALLEST = 370; // the highest of the three pictures before it is made to fit

test('with normal text the pictures of the introduction are as large as ever', async () => {
  assert.deepEqual((await introduction(616, [446, 482, 446])).scales, [1, 1, 1]);
  assert.deepEqual((await introduction(456, [286, 322, 286])).scales.map(s => s.toFixed(3)), ['0.692', '0.692', '0.692']);
});

test('with very large text each picture fits above its words, or is left out', async () => {
  const rooms = [260, 230, 190];
  const { scales } = await introduction(550, rooms);
  assert.equal(scales.length, 3);
  scales.forEach((s, i) => assert.ok(s * TALLEST <= rooms[i] + 0.01, `picture ${i + 1}: ${s * TALLEST} in ${rooms[i]}`));
  assert.deepEqual((await introduction(320, [0, 0, 40])).scales, []);
});

test('the words inside a picture keep their size; the ones to be read grow with the setting', async () => {
  const { inside, below } = await introduction(550, [260, 230, 190]);
  assert.ok(inside.length > 30, `${inside.length} words in the pictures`);
  assert.deepEqual(inside.filter(t => t.allowFontScaling !== false), []);
  assert.deepEqual(below.filter(t => t.allowFontScaling === false), []);
  assert.equal(below.filter(t => t.accessibilityRole === 'header').length, 3);
});
