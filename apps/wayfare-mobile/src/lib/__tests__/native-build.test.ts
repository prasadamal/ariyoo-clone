/** What a store build is made with: app.config.ts's own changes to Expo's Android project, and the repaired libraries (patches/). */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import appConfig from '../../../app.config';

const root = path.resolve(__dirname, '../../..');
type Mod = (c: unknown) => Promise<{ modResults: unknown }>;
const config = appConfig({ config: {}, projectRoot: root, staticConfigPath: null, packageJsonPath: null } as never) as unknown as { plugins: unknown[][]; mods: { android: Record<string, Mod> }; android: { blockedPermissions: string[] } };
const run = async (name: string, modResults: unknown) => (await config.mods.android[name]({ ...config, modResults, modRequest: {} })).modResults;
const STORAGE = 'android.permission.WRITE_EXTERNAL_STORAGE';

test('R8 may make the code faster: Expo’s template names the list of rules that lets it', async () => {
  const packed = execFileSync('tar', ['xzOf', path.join(root, 'node_modules/expo/template.tgz'), 'package/android/app/build.gradle'], { encoding: 'utf8' });
  const { contents } = (await run('appBuildGradle', { path: 'build.gradle', language: 'groovy', contents: packed })) as { contents: string };
  assert.match(contents, /proguardFiles getDefaultProguardFile\("proguard-android-optimize\.txt"\), "proguard-rules\.pro"/);
  assert.ok(!contents.includes('"proguard-android.txt"'));
  await assert.rejects(run('appBuildGradle', { path: 'build.gradle', language: 'groovy', contents: packed.replace('proguard-android.txt', 'other.txt') }), /Expo's build\.gradle changed/);
});

test('R8 leaves alone what Expo finds by its name, as long as Expo doesn’t say so itself', () => {
  const [, settings] = config.plugins.find(p => p[0] === 'expo-build-properties') as [string, { android: { extraProguardRules: string } }];
  const own = fs.readFileSync(path.join(root, 'node_modules/expo-modules-core/android/proguard-rules.pro'), 'utf8');
  for (const rule of ['-keep interface expo.modules.kotlin.records.Record', '-keep @interface expo.modules.kotlin.records.Field { *; }', '-keep @interface expo.modules.kotlin.records.Required { *; }']) assert.ok(settings.android.extraProguardRules.split('\n').includes(rule), rule);
  assert.ok(!own.includes('@interface expo.modules.kotlin.records.Field'), 'Expo brings the rule along now: R8_RULES in app.config.ts can go');
  // Merged by R8, the classes that make clips smaller asked Android 9 for a class of Android 12, and Wayfare closed.
  assert.ok(settings.android.extraProguardRules.split('\n').includes('-keep,allowshrinking,allowobfuscation class androidx.media3.transformer.** { *; }'));
});

test('the phone’s storage: only up to Android 9, where the camera needs it', async () => {
  const manifest = { manifest: { $: {}, 'uses-permission': [{ $: { 'android:name': STORAGE, 'android:maxSdkVersion': '32' } }, { $: { 'android:name': 'android.permission.CAMERA' } }], application: [{ $: { 'android:name': '.MainApplication' } }] } };
  const after = ((await run('manifest', manifest)) as typeof manifest).manifest;
  const asked = after['uses-permission'].filter(p => p.$['android:name'] === STORAGE);
  assert.deepEqual(asked, [{ $: { 'android:name': STORAGE, 'android:maxSdkVersion': '28', 'tools:replace': 'android:maxSdkVersion' } }]);
  assert.ok((after.$ as Record<string, string>)['xmlns:tools']);
  // Reading the gallery stays out for every phone: photos come through Android's own picker.
  for (const p of ['READ_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO']) assert.ok(config.android.blockedPermissions.includes(`android.permission.${p}`), p);
  assert.ok(!config.android.blockedPermissions.includes(STORAGE));
});

test('the repaired libraries are the ones installed, and the store build compiles them', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const file of fs.readdirSync(path.join(root, 'patches'))) {
    const [, name, version] = /^(.+)\+([^+]+)\.patch$/.exec(file)!;
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version, version, `${name} has a new version: does it still need ${file}?`);
  }
  assert.match(pkg.scripts.postinstall, /^patch-package --error-on-fail$/);
  const read = (file: string) => fs.readFileSync(path.join(root, 'node_modules', file), 'utf8');
  const route = read('expo-location/android/src/main/java/expo/modules/location/taskConsumers/LocationTaskConsumer.kt');
  assert.ok(route.includes('location.elapsedRealtimeNanos') && !/\blocation\.time\b/.test(route), 'a route goes on after the clock was set back');
  const share = read('expo-share-intent/android/src/main/java/expo/modules/shareintent/ExpoShareIntentModule.kt');
  assert.ok(!share.includes('getType(uri)!!') && !share.includes('null, null)!!'), 'a file without a type or a name arrives');
  // expo-location comes ready-made; only when it is built from its source does the repair get into the app.
  const fromSource: string[] = pkg.expo.autolinking.android.buildFromSource;
  assert.ok(fromSource.some(name => new RegExp(name).test('expo-location')));
  assert.ok(JSON.parse(read('expo-location/expo-module.config.json')).android.publication, 'no longer ready-made: buildFromSource can go');
});
