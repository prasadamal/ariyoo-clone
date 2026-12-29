import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import appConfig from '../../../app.config';

const root = path.resolve(__dirname, '../../..');
type Mod = (config: unknown) => Promise<{ modResults: never }>;
const config = appConfig({ config: {}, projectRoot: root, staticConfigPath: null, packageJsonPath: null } as never) as unknown as { mods: { android: Record<string, Mod> } };
const run = async (name: string, modResults: unknown) => (await config.mods.android[name]({ ...config, modResults, modRequest: {} })).modResults;

/** Android's start screen as the installed Expo makes it. */
function expoStartScreen() {
  const files = gunzipSync(fs.readFileSync(path.join(root, 'node_modules/expo/template.tgz'))).toString('utf8');
  const at = files.indexOf('class MainActivity : ReactActivity() {');
  return files.slice(files.lastIndexOf('package com.helloworld', at), files.indexOf('\n}\n', at) + 3);
}

test('a share, link or shortcut from before Android closed the app is dropped, and one that comes before the app has started is kept', async () => {
  const before = expoStartScreen();
  const { contents: after } = (await run('mainActivity', { path: 'MainActivity.kt', language: 'kt', contents: before })) as { contents: string };
  const order = (...parts: string[]) => {
    const places = parts.map(part => after.indexOf(part));
    assert.ok(places.every((place, i) => place > (places[i - 1] ?? -1)), `${parts.join(' … ')} in ${after}`);
  };
  order('override fun onCreate(', 'if (savedInstanceState != null || fromRecents) {', 'intent = android.content.Intent(android.content.Intent.ACTION_MAIN)', 'super.onCreate(null)');
  order('addOnNewIntentListener {', 'intent = it', 'initialURL = url', 'QuickActionsReactActivityLifecycleListener(this).onCreate(this, null)', 'super.onCreate(null)');
  assert.equal(((await run('mainActivity', { path: 'MainActivity.kt', language: 'kt', contents: after })) as { contents: string }).contents, after, 'writing it twice changes nothing more');
  // Nothing of Expo's own start screen is lost.
  for (const line of before.split('\n').filter(l => l.trim())) assert.ok(after.includes(line), line);
  // A coming Expo that writes it differently stops the build with a reason, not silently without the repair.
  await assert.rejects(run('mainActivity', { path: 'MainActivity.kt', language: 'kt', contents: before.replace('savedInstanceState: Bundle?', 'state: Bundle?') }), /Expo's MainActivity changed/);
});

test('Expo and the libraries still do what the start screen counts on', () => {
  const source = (file: string) => fs.readFileSync(path.join(root, 'node_modules', file), 'utf8');
  // What Expo takes never reaches the start screen's own listener, and what it doesn't take always does.
  assert.match(source('expo/android/src/main/java/expo/modules/ReactActivityDelegateWrapper.kt'), /fun onNewIntent\(intent: Intent\?\): Boolean \{\s+if \(!loadAppReady\.isCompleted\) \{\s+return false\s+\}/);
  assert.match(source('expo-linking/android/src/main/java/expo/modules/linking/LinkingReactActivityLifecycleListener.kt'), /fun onNewIntent\(intent: Intent\?\): Boolean \{\s+onReceiveURL\(intent\?\.data\)\s+return true/);
  assert.match(source('react-native/ReactAndroid/src/main/java/com/facebook/react/ReactActivity.java'), /void onNewIntent\(Intent intent\) \{\s+if \(!mDelegate\.onNewIntent\(intent\)\) \{\s+super\.onNewIntent\(intent\);/);
  assert.match(source('expo-linking/android/src/main/java/expo/modules/linking/ExpoLinkingModule.kt'), /companion object \{\s+var initialURL: Uri\? = null/);
  const onCreate = (file: string) => {
    const code = source(file);
    return code.slice(code.indexOf('override fun onCreate(activity: Activity'), code.indexOf('override fun onNewIntent') + 1 || undefined);
  };
  assert.match(onCreate('expo-quick-actions/android/src/main/java/expo/modules.quickactions/QuickActionsReactActivityLifecycleListener.kt'), /activity\?\.intent[\s\S]*launchAction = /);
  assert.match(onCreate('expo-share-intent/android/src/main/java/expo/modules/shareintent/ExpoShareIntentReactActivityLifecycleListener.kt'), /activity\?\.intent[\s\S]*isPending = true/);
  assert.match(
    onCreate('expo-notifications/android/src/main/java/expo/modules/notifications/service/delegates/ExpoNotificationLifecycleListener.kt'),
    /activity\.intent\?\.extras[\s\S]*onNotificationResponseFromExtras\(extras\)/,
  );
});

test('lines keep their last word on Android 15 and newer', async () => {
  const styles = (await run('styles', { resources: { style: [{ $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' }, item: [] }] } })) as {
    resources: { style: { $: { name: string; parent?: string }; item: { $: { name: string }; _: string }[] }[] };
  };
  const style = (name: string) => styles.resources.style.find(s => s.$.name === name);
  const value = (name: string, item: string) => style(name)?.item.find(i => i.$.name === item)?._;
  assert.equal(value('AppTheme', 'android:textViewStyle'), '@style/AppText');
  assert.equal(value('AppText', 'android:useBoundsForWidth'), 'false');
  assert.equal(style('AppText')?.$.parent, 'Widget.AppCompat.TextView');
  assert.equal(style('AppTheme')?.$.parent, 'Theme.AppCompat.DayNight.NoActionBar');
});
