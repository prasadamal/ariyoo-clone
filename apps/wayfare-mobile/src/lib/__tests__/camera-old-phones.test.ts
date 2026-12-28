/**
 * Android 7 to 9 and Wayfare's camera (photoPicker.ts). The picker library wants the storage permission there, which Wayfare
 * doesn't have, so its camera refused every time. Those phones go straight to the gallery; all others are asked as ever.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

type Button = { text: string; onPress?: () => void };
const phone = { OS: 'android', Version: 36 as number | string, asked: [] as Button[][], opened: [] as string[] };
const opens = (what: string) => async () => { phone.opened.push(what); return { canceled: false, assets: [{ uri: `file:///${what}.jpg`, width: 1, height: 1 }] }; };
const standIns: Record<string, unknown> = {
  'react-native': { Platform: phone, Alert: { alert: (_t: string, _b: unknown, buttons: Button[]) => phone.asked.push(buttons) } },
  'expo-image-picker': { UIImagePickerControllerQualityType: { High: 0 }, requestCameraPermissionsAsync: async () => ({ granted: true }), launchCameraAsync: opens('camera'), launchImageLibraryAsync: opens('gallery') },
  'expo-file-system/legacy': {},
  '../../lib/lockHold': { holdLock: (f: () => unknown) => f() },
};

/** The app on this phone, as it starts. */
function on(OS: string, Version: number | string) {
  Object.assign(phone, { OS, Version, asked: [], opened: [] });
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  const file = require.resolve('../../features/trip/photoPicker');
  delete require.cache[file];
  try {
    return require(file) as typeof import('../../features/trip/photoPicker');
  } finally {
    delete require.cache[file];
    loader._load = realLoad;
  }
}

for (const version of [24, 26, 28]) {
  test(`Android API ${version}: adding a photo opens the gallery at once, without a camera that can't work`, async () => {
    const { pickPhotos, canOpenCamera } = on('android', version);
    const told: string[] = [];
    const [photo] = await pickPhotos(true, source => told.push(source));
    assert.equal(canOpenCamera(), false);
    assert.deepEqual([phone.asked.length, phone.opened, told, photo.uri, photo.fromCamera], [0, ['gallery'], ['library'], 'file:///gallery.jpg', undefined]);
  });
}

for (const [OS, version] of [['android', 29], ['android', 36], ['ios', '18.2']] as const) {
  test(`${OS} ${version}: camera or gallery is still asked`, async () => {
    const { pickPhotos, canOpenCamera } = on(OS, version);
    const photos = pickPhotos();
    assert.equal(canOpenCamera(), true);
    assert.deepEqual(phone.asked[0].map(b => b.text), ['Take photo', 'Choose from library', 'Cancel']);
    phone.asked[0][0].onPress!();
    assert.deepEqual([(await photos)[0].fromCamera, phone.opened], [true, ['camera']]);
  });
}

test('a moment takes clips too: the camera asks photo or clip in a second step (Android shows three buttons at most)', async () => {
  const { pickPhotos } = on('android', 36);
  const photos = pickPhotos(true, undefined, { videos: true });
  assert.deepEqual(phone.asked[0].map(b => b.text), ['Camera', 'Choose from library', 'Cancel']);
  phone.asked[0][0].onPress!();
  assert.deepEqual(phone.asked[1].map(b => b.text), ['Take photo', 'Record a clip', 'Cancel']);
  phone.asked[1][1].onPress!();
  assert.deepEqual([(await photos)[0].fromCamera, phone.opened], [true, ['camera']]);
});
