/**
 * Android 7 to 9 and Wayfare's camera (photoPicker.ts). The picker library wants the storage permission there, which Wayfare
 * doesn't have, so its camera refused every time. Those phones go straight to the gallery; all others are asked as ever.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';
import { asksForPhotosItself } from '../device';

type Button = { text: string; onPress?: () => void };
const phone = { OS: 'android', Version: 36 as number | string, asked: [] as Button[][], opened: [] as string[] };
const browser = { DEVICE: 'phone', BROWSER_ASKS_FOR_PHOTOS: false };
const opens = (what: string) => async (options?: { onChosen?: () => void }) => { phone.opened.push(what); options?.onChosen?.(); return { canceled: false, assets: [{ uri: `file:///${what}.jpg`, width: 1, height: 1 }] }; };
const standIns: Record<string, unknown> = {
  'react-native': { Platform: phone, Alert: { alert: (_t: string, _b: unknown, buttons: Button[]) => phone.asked.push(buttons) } },
  'expo-image-picker': { UIImagePickerControllerQualityType: { High: 0 }, requestCameraPermissionsAsync: async () => ({ granted: true }), launchCameraAsync: opens('camera'), launchImageLibraryAsync: opens('gallery') },
  'expo-file-system/legacy': {},
  '../../lib/device': browser,
  '../../lib/lockHold': { holdLock: (f: () => unknown) => f() },
};

/** The app on this phone, as it starts. */
function on(OS: string, Version: number | string, asksItself = false) {
  Object.assign(phone, { OS, Version, asked: [], opened: [] });
  browser.BROWSER_ASKS_FOR_PHOTOS = asksItself;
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

test('in a browser that asks by itself (iPhone, computer) its own menu opens at once, and busy starts with the choice', async () => {
  const { pickPhotos, asksWhereFrom } = on('web', 0, true);
  const told: string[] = [];
  const picked = pickPhotos(true, source => told.push(source), { videos: true });
  assert.deepEqual([asksWhereFrom(), phone.asked.length, phone.opened], [false, 0, ['gallery']]);
  assert.equal((await picked)[0].uri, 'file:///gallery.jpg');
  assert.deepEqual(told, ['library']);
});

test('its menu closed without a photo: nothing was ever on its way', async () => {
  const { pickPhotos } = on('web', 0, true);
  const picker = standIns['expo-image-picker'] as { launchImageLibraryAsync: unknown };
  const before = picker.launchImageLibraryAsync;
  picker.launchImageLibraryAsync = async () => ({ canceled: true, assets: null });
  try {
    const told: string[] = [];
    assert.deepEqual([await pickPhotos(true, source => told.push(source)), told], [[], []]);
  } finally {
    picker.launchImageLibraryAsync = before;
  }
});

test('which browsers ask by themselves', () => {
  assert.equal(asksForPhotosItself({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15' }), true);
  assert.equal(asksForPhotosItself({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15' }), true, 'also an iPad, which says it is a Mac');
  assert.equal(asksForPhotosItself({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0' }), true);
  assert.equal(asksForPhotosItself({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0.0.0 Mobile' }), false);
});
