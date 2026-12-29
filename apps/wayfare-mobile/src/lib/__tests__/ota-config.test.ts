import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SourceSkips } from 'expo/fingerprint';
import appConfig, { LAUNCH_WAIT_MS } from '../../../app.config';
import { bundleProblems, noMatchingBuildMessage, parsePublishArgs, profileForChannel, updateEnv, versionLabel } from '../otaRules';

const root = path.resolve(__dirname, '../../..');
const eas = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fingerprint = require(path.join(root, 'fingerprint.config.js'));
const config = appConfig({ config: {}, projectRoot: root, staticConfigPath: null, packageJsonPath: null } as never);

test('fixes come from this project on EAS Update, and a start waits a little for a new one', () => {
  const projectId = (config.extra as { eas: { projectId: string } }).eas.projectId;
  assert.equal(config.updates?.url, `https://u.expo.dev/${projectId}`);
  // The wait for a new fix is written by a plugin (withLatestFixOnOpen) so it stays out of the fingerprint;
  // the config keeps 0, so the fingerprint is the same as the store builds made before it.
  assert.equal(config.updates?.fallbackToCacheTimeout, 0);
  // Long enough for a fix to download on mobile data; no longer than a person waits at a start screen.
  assert.ok(LAUNCH_WAIT_MS >= 3000 && LAUNCH_WAIT_MS <= 15000, `LAUNCH_WAIT_MS ${LAUNCH_WAIT_MS}`);
  assert.equal(config.updates?.checkAutomatically, 'ON_LOAD');
  assert.notEqual(config.updates?.enabled, false);
  // A fix only reaches builds with exactly the same native code.
  assert.deepEqual(config.runtimeVersion, { policy: 'fingerprint' });
});

test('store builds listen on their own channel; development builds on none', () => {
  assert.equal(eas.build.production.channel, 'production');
  assert.equal(eas.build.preview.channel, 'preview');
  assert.equal(eas.build.development.channel, undefined);
  assert.equal(profileForChannel(eas, 'production').name, 'production');
  assert.match(profileForChannel(eas, 'production').env.EXPO_PUBLIC_SUPABASE_URL, /^https:\/\//);
  assert.throws(() => profileForChannel(eas, 'staging'), /No store build profile .* "staging"/);
});

test('the native fingerprint ignores only what cannot change native code', () => {
  for (const skip of [SourceSkips.PackageJsonScriptsAll, SourceSkips.GitIgnore, SourceSkips.ExpoConfigVersions]) {
    assert.ok(fingerprint.sourceSkips & skip, `expected skip ${SourceSkips[skip]}`);
  }
  // App config (plugins, permissions, icons) must stay in: those are native.
  for (const kept of [SourceSkips.ExpoConfigAll, SourceSkips.ExpoConfigAssets, SourceSkips.ExpoConfigExtraSection]) {
    assert.equal(fingerprint.sourceSkips & kept, 0, `must not skip ${SourceSkips[kept]}`);
  }
  assert.deepEqual(fingerprint.ignorePaths, ['eas.json']);
});

test('publishing needs a channel and a message; defaults to Android and everyone', () => {
  assert.deepEqual(parsePublishArgs(['--channel', 'production', '--message', 'Fix totals']), {
    channel: 'production',
    message: 'Fix totals',
    platforms: ['android'],
    rollout: undefined,
    undo: false,
    dryRun: false,
  });
  assert.deepEqual(parsePublishArgs(['--channel', 'preview', '--message', 'x', '--platform', 'all', '--rollout', '20', '--dry-run']).platforms, ['android', 'ios']);
  assert.equal(parsePublishArgs(['--channel', 'preview', '--message', 'x', '--rollout', '20']).rollout, 20);
  assert.throws(() => parsePublishArgs(['--message', 'x']), /--channel/);
  assert.throws(() => parsePublishArgs(['--channel', 'production']), /--message/);
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', '  ']), /--message/);
  assert.throws(() => parsePublishArgs(['--channel', '--message', 'x']), /--channel needs a value/);
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--rollout', '0']), /1 to 100/);
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--rollout', '12.5']), /1 to 100/);
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--platform', 'web']), /android, ios or all/);
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--undo', '--rollout', '10']), /--undo/);
  assert.throws(() => parsePublishArgs(['--channel', 'production', '--message', 'x', '--force']), /Unknown option --force/);
  assert.equal(parsePublishArgs(['--channel', 'production', '--message', 'x', '--undo']).undo, true);
});

test('a fix is bundled with the store build settings, never the shell or .env files', () => {
  const env = updateEnv(
    { PATH: '/bin', EXPO_TOKEN: 't', EXPO_PUBLIC_SUPABASE_URL: 'https://local.test', EXPO_PUBLIC_WAYFARE_SOCIAL: '1' },
    { EXPO_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k' }
  );
  assert.deepEqual(env, {
    PATH: '/bin',
    EXPO_TOKEN: 't',
    EXPO_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k',
    EXPO_NO_DOTENV: '1',
  });
});

test('a fix that would lose the server address is stopped before upload', () => {
  const env = { EXPO_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co' };
  const big = 'x'.repeat(200_000);
  assert.deepEqual(bundleProblems(`${big}"https://abcd.supabase.co"`, env), []);
  assert.match(bundleProblems(big, env).join(), /does not contain abcd\.supabase\.co/);
  assert.match(bundleProblems(big, {}).join(), /no EXPO_PUBLIC_SUPABASE_URL/);
  assert.match(bundleProblems('abcd.supabase.co', env).join(), /suspiciously small/);
});

test('no matching store build explains why nothing was published', () => {
  const text = noMatchingBuildMessage('production', 'android', '03d68acbbc2ae9067ab3f97491180ea490d450d3');
  assert.match(text, /reach no one/);
  assert.match(text, /new store build/);
  assert.match(text, /03d68acbbc2a…/);
  assert.doesNotMatch(text, /Firebase/);
});

test('a machine without the Firebase file is told so, not that the app needs a new store build', () => {
  // The file is in every store build, so without it no phone matches, not even for an undo.
  const text = noMatchingBuildMessage('production', 'android', '268a0ac9e77e52c18d786240893bb4b052033f4d', false);
  assert.match(text, /GOOGLE_SERVICES_JSON/);
  assert.match(text, /wayfare-ota\.yml/);
  assert.doesNotMatch(text, /needs a new store build/);
  // iPhone builds don't carry it.
  assert.match(noMatchingBuildMessage('production', 'ios', '268a0ac9e77e', false), /new store build/);
});

test('reports and Settings say which fix a phone runs', () => {
  const embedded = { isEnabled: true, isEmbeddedLaunch: true, updateId: 'a1b2c3d4-0000-4000-8000-000000000000' };
  assert.equal(versionLabel('0.9.0', embedded), '0.9.0');
  assert.equal(versionLabel('0.9.0', { ...embedded, isEmbeddedLaunch: false }), '0.9.0+a1b2c3d4');
  assert.equal(versionLabel('0.9.0', { isEnabled: false, isEmbeddedLaunch: false, updateId: null }), '0.9.0');
  // Reports keep app_version to 20 characters (supabase app_events / app_feedback).
  assert.ok(versionLabel('10.20.300', { ...embedded, isEmbeddedLaunch: false }).length <= 20);
});
