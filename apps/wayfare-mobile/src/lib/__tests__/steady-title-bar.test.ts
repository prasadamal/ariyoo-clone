/**
 * A page's title bar is the same whether "Discard changes?" is on guard or not (src/ui/steadyTitleBar.ts). It isn't by
 * itself: the page stack changes one of its settings, and on Android a title bar that changes in the moment its page goes
 * leaves the whole app blank. The page stack here is the library's own; only the phone's parts under it are stand-ins,
 * and they write down what the title bar is given.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import * as React from 'react';

const { renderToStaticMarkup } = require('react-dom/server') as { renderToStaticMarkup: (page: React.ReactElement) => string };
const APP = path.resolve(__dirname, '../../..');
const VIEW = path.join(APP, 'node_modules/expo-router/build/react-navigation/native-stack/views/NativeStackView.native.js');

/** What the title bars of a stack with two pages get on this phone: the one above is the page with the guard. */
function titleBars(OS: 'android' | 'ios', guard: 'on' | 'off', steady = true) {
  const phone = { OS, Version: OS === 'ios' ? '18.2' : 34, select: (o: Record<string, unknown>) => (OS in o ? o[OS] : o.default) };
  const bars: Record<string, unknown>[] = [];
  const inside = (p: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, p.children);
  const nothing = () => null;
  // As the library keeps it: a page has a line in this list only while its guard is on.
  const PreventRemove = { usePreventRemoveContext: () => ({ preventedRoutes: guard === 'on' ? { journey: { preventRemove: true } } : {} }) };
  const standIns: Record<string, unknown> = {
    'react-native': {
      Platform: phone, StatusBar: { currentHeight: 24 }, View: inside, useAnimatedValue: () => ({ setValue: nothing }),
      Animated: { add: () => ({}), event: () => nothing, createAnimatedComponent: () => inside, View: inside },
      StyleSheet: { create: (s: unknown) => s, absoluteFill: {}, flatten: (s: unknown) => Object.assign({}, ...[s].flat(9).filter(Boolean)) },
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }) },
    'react-native-screens': {
      ScreenStack: inside, compatibilityFlags: {}, isSearchBarAvailableForCurrentPlatform: false,
      ScreenStackItem: (p: { headerConfig: Record<string, unknown>; children?: React.ReactNode }) => { bars.push(p.headerConfig); return inside(p); },
      ScreenStackHeaderLeftView: inside, ScreenStackHeaderCenterView: inside, ScreenStackHeaderRightView: inside,
    },
    'expo-glass-effect': { isLiquidGlassAvailable: () => false },
    './FontProcessor': { processFonts: (f: unknown[]) => f },
    '../../elements': {
      HeaderShownContext: React.createContext(false), HeaderHeightContext: React.createContext(undefined), HeaderBackContext: React.createContext(undefined),
      SafeAreaProviderCompat: inside, HeaderTitle: nothing, getDefaultHeaderHeight: () => 56,
      getHeaderTitle: (o: { title?: string }, name: string) => o.title ?? name,
      useFrameSize: (pick: (f: { width: number; height: number }) => unknown) => pick({ width: 393, height: 851 }),
    },
    '../../native': {
      useTheme: () => ({ dark: false, colors: { background: '#fff', text: '#000', primary: '#00f', card: '#fff' }, fonts: { regular: {}, medium: {}, bold: {}, heavy: {} } }),
      useLocale: () => ({ direction: 'ltr' }), NavigationProvider: inside, StackActions: {}, ...PreventRemove,
    },
  };
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  const ours = path.join(APP, 'src/ui/steadyTitleBar.ts');
  const fresh = Object.keys(require.cache).filter(f => f.includes('/native-stack/') || f === ours);
  fresh.forEach(f => delete require.cache[f]);
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  try {
    const { steadyTitleBar } = require(ours) as typeof import('../../ui/steadyTitleBar');
    const { NativeStackView } = require(VIEW) as { NativeStackView: React.ComponentType<Record<string, unknown>> };
    const page = (key: string, title: string) => ({ route: { key, name: key }, navigation: {}, render: nothing, options: { ...(steady ? steadyTitleBar : {}), title } });
    renderToStaticMarkup(React.createElement(NativeStackView, {
      state: { key: 'stack', index: 1, routes: [{ key: 'home', name: 'home' }, { key: 'journey', name: 'journey' }], preloadedRoutes: [] },
      descriptors: { home: page('home', 'Home'), journey: page('journey', 'Journey') }, navigation: {}, describe: nothing,
    }));
    return bars.map(({ children: _drawn, ...settings }) => settings);
  } finally {
    loader._load = realLoad;
    Object.keys(require.cache).filter(f => f.includes('/native-stack/') || f === ours).forEach(f => delete require.cache[f]);
  }
}

test('Android: a page’s title bar is the same with the guard on and off', () => {
  const off = titleBars('android', 'off');
  assert.deepEqual(off.map(b => b.title), ['Home', 'Journey']); // the title bars were really handed over
  assert.deepEqual(titleBars('android', 'on'), off);
});

test('without Wayfare’s setting the library still changes it: the day it doesn’t, the setting can go', () => {
  assert.notDeepEqual(titleBars('android', 'on', false), titleBars('android', 'off', false));
});

test('iPhones keep the menu of the back button, except while the guard is on', () => {
  assert.deepEqual((['off', 'on'] as const).map(guard => titleBars('ios', guard)[1].disableBackButtonMenu), [false, true]);
});

test('the app’s page stack uses the setting, and no page changes it', () => {
  const source = (dir: string): [string, string][] => fs.readdirSync(path.join(APP, dir), { withFileTypes: true }).flatMap(f =>
    f.isDirectory() ? (f.name === '__tests__' ? [] : source(`${dir}/${f.name}`)) : f.name.endsWith('.tsx') ? [[`${dir}/${f.name}`, fs.readFileSync(path.join(APP, dir, f.name), 'utf8')]] : []);
  const pages = [...source('app'), ...source('src')];
  assert.deepEqual(pages.filter(([, s]) => /<Stack\b(?!\.)/.test(s)).map(([f, s]) => [f, /<Stack\b[^>]*?screenOptions=\{\(\{ navigation, route \}\) => \(\{\s*\.\.\.steadyTitleBar,/.test(s)]), [['app/_layout.tsx', true]]);
  assert.deepEqual(pages.filter(([, s]) => s.includes('headerBackButtonMenuEnabled')).map(([f]) => f), []);
});
