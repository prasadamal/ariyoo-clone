/**
 * A page that has done its work closes; it isn't replaced with a second Journeys (src/lib/goBack.ts). And a list shown
 * again is read again.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const APP = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(APP, file), 'utf8');

test('the library: a page replaced with Journeys leaves two of them, one that goes back leaves one', () => {
  const { StackRouter } = require(path.join(APP, 'node_modules/expo-router/build/react-navigation/routers/StackRouter.js'));
  const routeNames = ['(tabs)', 'trip/[id]', 'quick/[action]'];
  const options = { routeNames, routeParamList: {}, routeGetIdList: {} };
  const open = (...names: string[]) => ({ key: 'stack', type: 'stack', stale: false, index: names.length - 1, routeNames, preloadedRoutes: [], routes: names.map((name, i) => ({ key: `${name}-${i}`, name })) });
  const after = (names: string[], action: object) => StackRouter({}).getStateForAction(open(...names), action, options).routes.map((r: { name: string }) => r.name);
  assert.deepEqual(after(['(tabs)', 'trip/[id]'], { type: 'REPLACE', payload: { name: '(tabs)' } }), ['(tabs)', '(tabs)']);
  assert.deepEqual(after(['(tabs)', 'trip/[id]'], { type: 'GO_BACK' }), ['(tabs)']);
  assert.deepEqual(after(['(tabs)', 'quick/[action]'], { type: 'POP_TO', payload: { name: '(tabs)' } }), ['(tabs)']); // a widget's button
});

test('only pages that have nothing under them, or can’t tell, are replaced with Journeys', () => {
  const files = (dir: string): string[] => fs.readdirSync(path.join(APP, dir), { withFileTypes: true }).flatMap(f =>
    f.isDirectory() ? (f.name === '__tests__' ? [] : files(`${dir}/${f.name}`)) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []);
  const found = [...files('app'), ...files('src')].flatMap(f => (read(f).match(/router\.replace\('\/(\(tabs\))?'\)/g) ?? []).map(() => f)).sort();
  assert.deepEqual(found, [
    'app/+not-found.tsx',
    'app/_layout.tsx', // a page that is switched off
    'app/_layout.tsx', // signed in: the page underneath may belong to the time before
    'app/invite/[token].tsx',
    'app/invite/[token].tsx',
    'app/login.tsx',
    'app/onboarding.tsx',
    'app/quick/[action].tsx',
    'app/quick/[action].tsx',
    'app/quick/[action].tsx',
    'app/reset-password.tsx',
    'app/reset-password.tsx',
    'app/trip/new.tsx', // only when it can't go back, like the next two
    'src/features/trip/TripCrew.tsx',
    'src/lib/goBack.ts',
    'src/ui/HomeArrow.tsx', // only in a browser, on a page with nothing under it
    'src/ui/JourneyGone.tsx',
  ].sort());
});

test('a page closes with something to show, also when it was refreshed or opened from its link', () => {
  const files = (dir: string): string[] => fs.readdirSync(path.join(APP, dir), { withFileTypes: true }).flatMap(f =>
    f.isDirectory() ? (f.name === '__tests__' ? [] : files(`${dir}/${f.name}`)) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []);
  // Back alone does nothing there: Save saved, and the page stayed as if it hadn't.
  const alone = [...files('app'), ...files('src')].filter(f => read(f).split('\n').some(line => line.includes('router.back()') && !line.includes('router.canGoBack()')));
  assert.deepEqual(alone, []);
});

test('the search reads the journal again when it comes back from what it found', () => {
  const page = read('app/find.tsx');
  assert.match(page, /useFocusEffect\(\s*useCallback\(\(\) => \{\s*Promise\.all\(\[listAllEntries\(\), listTrips\(\)\]\)/);
  assert.equal(page.match(/listAllEntries\(\)/g)?.length, 1);
});
