// The iPhone widget and Live Activity layouts are turned into text by Babel and run in iOS's widget
// process, where only their arguments and SwiftUI names exist. This runs them the same way, for every
// size and colour scheme, so a reference to anything outside (which would show a blank widget on a
// phone) fails here instead.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { iosWidgetProps } from '../iosWidgetRules';
import { EMPTY_SNAPSHOT } from '../../widgets/widgetView';

type Template = { expressions: unknown[]; quasis: { value: { cooked: string } }[] };
// Babel ships no types here; only these three calls are used (the same ones Metro makes).
const babel = require('@babel/core') as {
  transformFileSync(file: string, options: object): { code: string } | null;
  parseSync(code: string, options: object): object | null;
  traverse(ast: object, visitor: { TemplateLiteral(p: { node: Template }): void }): void;
};

const SWIFT_UI = ['HStack', 'VStack', 'Image', 'Link', 'Spacer', 'Text'];
const MODIFIERS = ['containerBackground', 'font', 'foregroundStyle', 'frame', 'lineLimit', 'monospacedDigit', 'padding', 'widgetURL'];

function layoutOf(file: string): (props: object, env: object) => unknown {
  const filename = path.join(__dirname, '../../ios', file);
  const out = babel.transformFileSync(filename, { filename, caller: { name: 'metro', platform: 'ios', bundler: 'metro' } });
  const found: Template[] = [];
  babel.traverse(babel.parseSync(out!.code, { filename: 'out.js' })!, { TemplateLiteral(p) { found.push(p.node); } });
  const literal = found[0];
  assert.ok(literal, `${file}: no layout string (is the 'widget' directive still first?)`);
  assert.equal(literal.expressions.length, 0);
  const source = literal.quasis.map(q => q.value.cooked).join('');
  const element = (type: string) => (props: object) => ({ type, props });
  const names = [...SWIFT_UI, ...MODIFIERS, '_jsx', '_jsxs'];
  const values = [
    ...SWIFT_UI.map(element),
    ...MODIFIERS.map(m => (...args: unknown[]) => ({ modifier: m, args })),
    (type: (p: object) => unknown, props: object) => type(props),
    (type: (p: object) => unknown, props: object) => type(props),
  ];
  return new Function(...names, `"use strict"; return (${source});`)(...values);
}

test('the Live Activity layout runs on its own for every state and colour scheme', () => {
  const layout = layoutOf('JourneyActivity.tsx');
  const now = Date.now();
  for (const props of [
    { route: true, live: false, startedAt: now, km: null, liveUntil: null },
    { route: true, live: true, startedAt: now, km: '4.2 km', liveUntil: now + 3600_000 },
    { route: false, live: true, startedAt: now, km: null, liveUntil: now + 3600_000 },
  ]) {
    for (const env of [{ colorScheme: 'light' }, { colorScheme: 'dark' }, { colorScheme: 'dark', isLuminanceReduced: true }]) {
      const out = layout(props, env) as Record<string, unknown>;
      for (const key of ['banner', 'compactLeading', 'compactTrailing', 'minimal', 'expandedLeading', 'expandedTrailing', 'expandedBottom']) {
        assert.ok(out[key], `missing ${key}`);
      }
    }
  }
});

test('the journey widget layout runs on its own for every size and colour scheme', () => {
  const layout = layoutOf('TripWidget.tsx');
  const props = iosWidgetProps(EMPTY_SNAPSHOT, new Date());
  for (const widgetFamily of ['systemSmall', 'systemMedium', 'accessoryRectangular', 'accessoryInline']) {
    for (const colorScheme of ['light', 'dark']) {
      assert.ok(layout(props, { widgetFamily, colorScheme, date: new Date() }), widgetFamily);
    }
  }
});
