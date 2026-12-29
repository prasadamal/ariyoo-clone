/**
 * "A new version is ready. Restart" (src/components/NewVersionLine.tsx): when Wayfare looks for one, when it offers it,
 * and what a restart inside the app must not open a second time. The line itself is checked on phones: CHECKS=new-version.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { ASK_EVERY_MS, fitsBuild, runsAlready, runsHere, timeToAsk } from '../newVersionRules';

const root = path.join(__dirname, '..', '..', '..');

test('an app that comes back to the front looks for a new version once an hour at most', () => {
  assert.equal(ASK_EVERY_MS, 60 * 60 * 1000);
  assert.equal(timeToAsk(0), false);
  assert.equal(timeToAsk(ASK_EVERY_MS - 1), false);
  assert.equal(timeToAsk(ASK_EVERY_MS), true);
});

test('a version that broke at its start on this phone is not offered again; any other one is', () => {
  assert.equal(runsHere({ reason: 'updatePreviouslyFailed' }), false);
  assert.equal(runsHere({}), true);
  assert.equal(runsHere({ reason: 'noUpdateAvailableOnServer' }), true);
  // The word is expo-updates' own: an upgrade that changes it has to be noticed.
  const types = fs.readFileSync(path.join(root, 'node_modules/expo-updates/build/Updates.types.d.ts'), 'utf8');
  assert.match(types, /UPDATE_PREVIOUSLY_FAILED = "updatePreviouslyFailed"/);
});

test('a version made for a build with other native code is not offered', () => {
  assert.equal(fitsBuild({ runtimeVersion: '0a94112c' }, '0a94112c'), true);
  assert.equal(fitsBuild({ runtimeVersion: '03d68acb' }, '0a94112c'), false);
  // Not said by one side: the phone itself decides what it runs.
  assert.equal(fitsBuild({}, '0a94112c'), true);
  assert.equal(fitsBuild(undefined, '0a94112c'), true);
  assert.equal(fitsBuild({ runtimeVersion: '0a94112c' }, null), true);
});

test('the version that is running already is not offered', () => {
  assert.equal(runsAlready('4BBAD411-ea0f', '4bbad411-ea0f'), true);
  assert.equal(runsAlready('8c2ef058-d57a', '4bbad411-ea0f'), false);
  assert.equal(runsAlready('8c2ef058-d57a', null), false);
  assert.equal(runsAlready(undefined, null), false);
});

/** Links from outside, as Wayfare's code sees them after that many restarts inside the running app. */
function opened(t: TestContext, restartCount: number | null) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) =>
    request === 'expo' ? { requireOptionalNativeModule: () => (restartCount === null ? null : { initialContext: { restartCount } }) } : realLoad.call(loader, request, ...rest);
  const own = [require.resolve('../oldLink'), require.resolve('../../../app/+native-intent')];
  const forget = () => own.forEach(m => delete require.cache[m]);
  forget();
  try {
    return (require('../../../app/+native-intent') as typeof import('../../../app/+native-intent')).redirectSystemPath;
  } finally {
    loader._load = realLoad;
    forget();
  }
}

test('after a restart inside the app, the link that opened it is not opened again; a later one is', t => {
  const link = opened(t, 1);
  assert.equal(link({ path: '/trip/abc-123', initial: true }), '/');
  assert.equal(link({ path: '/trip/abc-123', initial: false }), '/trip/abc-123');
  t.mock.timers.tick(10_000);
  assert.equal(link({ path: '/trip/abc-123', initial: true }), '/trip/abc-123');
});

test('a normal start opens its link, also where updates are off', t => {
  assert.equal(opened(t, 0)({ path: '/trip/abc-123', initial: true }), '/trip/abc-123');
  t.mock.timers.reset();
  assert.equal(opened(t, null)({ path: '/trip/abc-123', initial: true }), '/trip/abc-123');
});

test('the line stands on Journeys and on the sign-in page, and nowhere something can be half-written', () => {
  const pages: string[] = [];
  const look = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') look(file);
      } else if (/<NewVersionLine/.test(fs.readFileSync(path.join(root, file), 'utf8'))) pages.push(file);
    }
  };
  look('app');
  look('src');
  assert.deepEqual(pages.sort(), ['app/(tabs)/index.tsx', 'src/features/auth/AuthScreen.tsx']);
});
