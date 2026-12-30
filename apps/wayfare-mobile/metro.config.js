// Metro (the bundler) settings. All of it is for the browser version (scripts/build-web.mjs, npm run web); phone builds are
// unaffected.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The on-device database runs in the browser as a WebAssembly file.
config.resolver.assetExts.push('wasm');

// Native-only views (maps, Lottie) have .web.tsx stand-ins next to them, picked automatically.

// Parts of the phone that a browser has in another form, or not at all: what takes their place there (src/web/).
const onTheWeb = {
  'expo-calendar/legacy': 'calendar',
  'expo-file-system/legacy': 'fileSystem',
  'expo-image-manipulator': 'imageManipulator',
  'expo-image-picker': 'imagePicker',
  'expo-local-authentication': 'localAuthentication',
  'expo-location': 'location',
  'expo-notifications': 'notifications',
  'expo-quick-actions': 'quickActions',
  'expo-quick-actions/router': 'quickActions',
  'expo-share-intent': 'shareIntent',
  'expo-sharing': 'sharing',
  'expo-sms': 'sms',
  'expo-task-manager': 'taskManager',
  'expo-updates': 'updates',
  'expo-video-thumbnails': 'videoThumbnails',
  'react-native-view-shot': 'viewShot',
};
const standIn = name => ({ type: 'sourceFile', filePath: path.join(__dirname, 'src', 'web', name) });
const pressable = path.join('react-native-web', 'dist', 'exports', 'Pressable', 'index.js');
const sqlite = `${path.sep}${path.join('node_modules', 'expo-sqlite', 'web')}`;

config.resolver.resolveRequest = (context, name, platform) => {
  const resolve = context.resolveRequest;
  if (platform !== 'web') return resolve(context, name, platform);
  if (Object.hasOwn(onTheWeb, name)) return standIn(`${onTheWeb[name]}.ts`);
  // expo-sqlite's worker, with a store that one sleeping iPhone tab can't keep to itself (src/web/keptVfs.js).
  if (context.originModulePath.includes(sqlite)) {
    if (name === './worker') return standIn('journalWorker.js');
    if (name.endsWith('/AccessHandlePoolVFS')) return standIn('keptVfs.js');
  }
  const found = resolve(context, name, platform);
  // Every button in the browser: with the touch area it has on a phone (src/web/pressable.tsx).
  if (found.type === 'sourceFile' && found.filePath.endsWith(pressable) && !context.originModulePath.endsWith(path.join('src', 'web', 'pressable.tsx'))) return standIn('pressable.tsx');
  return found;
};

module.exports = config;
