/** Clips that can't be kept (photoPicker.ts, goodClips), and how the photos are asked for on Android. */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

const MB = 1024 * 1024;
const phone = { OS: 'android', Version: 36, free: 9000 * MB as number | null, gallery: [] as string[], galleryTakes: true, dropped: [] as string[], asked: [] as Record<string, unknown>[] };
const standIns: Record<string, unknown> = {
  'react-native': { Platform: phone, Alert: { alert: (_t: string, _b: unknown, buttons: { text: string; onPress?: () => void }[]) => buttons.find(b => /library/.test(b.text))!.onPress!() } },
  'expo-image-picker': { UIImagePickerControllerQualityType: { High: 0 }, launchImageLibraryAsync: async (options: Record<string, unknown>) => { phone.asked.push(options); return { canceled: false, assets: [{ uri: 'file:///a.jpg' }], leftBehind: 0 }; } },
  'expo-file-system/legacy': {
    getFreeDiskStorageAsync: async () => { if (phone.free == null) throw new Error('unknown'); return phone.free; },
    getInfoAsync: async (uri: string) => ({ exists: true, size: Number(/(\d+)mb/.exec(uri)?.[1] ?? 1) * MB }),
  },
  '../../lib/clipShrink': { clipLimitMb: (uri: string) => (/smaller/.test(uri) ? 500 : 150) },
  '../../lib/device': { DEVICE: 'phone', BROWSER_ASKS_FOR_PHOTOS: false },
  '../../lib/lockHold': { holdLock: (f: () => unknown) => f() },
  '../../lib/localFiles': { dropPickedCopies: async (list: { uri: string }[]) => void phone.dropped.push(...list.map(p => p.uri)) },
  '../../lib/saveToGallery': { copyFilesToGallery: async (uris: string[]) => { if (!phone.galleryTakes) return 0; phone.gallery.push(...uris); return uris.length; } },
};
function picker(OS = 'android') {
  Object.assign(phone, { OS, free: 9000 * MB, gallery: [], galleryTakes: true, dropped: [], asked: [] });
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
const clip = (name: string, seconds: number | null, mb: number | null, more = {}) => ({ uri: `file:///${name}.mp4`, video: { durationMs: seconds && seconds * 1000, fileSize: mb && mb * MB, mimeType: 'video/mp4' }, ...more });

test('a clip just recorded that is too big goes to the gallery instead of getting lost', async () => {
  const { goodClips } = picker();
  const said: string[] = [];
  const photo = { uri: 'file:///p.jpg' };
  assert.deepEqual(await goodClips([photo, clip('4k', 50, 380, { fromCamera: true })], m => said.push(m)), [photo]);
  assert.deepEqual(phone.gallery, ['file:///4k.mp4']);
  assert.match(said[0], /over 150 MB.*It is in your gallery\.$/);
  // The gallery refuses: the file stays, and nothing false is said.
  phone.galleryTakes = false;
  phone.dropped = [];
  await goodClips([clip('again', 50, 380, { fromCamera: true })], m => said.push(m));
  assert.doesNotMatch(said[1], /in your gallery/);
  assert.deepEqual(phone.dropped, []);
});

test('chosen from the gallery: the copy goes, the clip itself is not touched; several are said once', async () => {
  const { goodClips } = picker();
  const said: string[] = [];
  const good = clip('good', 20, 40);
  assert.deepEqual(await goodClips([clip('film', 900, 40), good, clip('huge', 30, 700)], m => said.push(m)), [good]);
  assert.deepEqual([phone.gallery, phone.dropped], [[], ['file:///film.mp4', 'file:///huge.mp4']]);
  assert.equal(said.length, 1);
  assert.match(said[0], /^2 clips are not added\. Clips can be up to 60 seconds\./);
});

test('size not told: the file is looked at; and there has to be room for all of them', async () => {
  const { goodClips } = picker();
  const said: string[] = [];
  assert.equal((await goodClips([clip('unknown-400mb', null, null)], m => said.push(m))).length, 0);
  assert.match(said[0], /over 150 MB/);
  phone.free = 400 * MB;
  const [one, two] = [clip('one', 10, 120), clip('two', 10, 120)];
  assert.deepEqual(await goodClips([one, two], m => said.push(m)), [one], 'room for the first, not for the second');
  assert.match(said[1], /enough room/);
  phone.free = null;
  assert.deepEqual(await goodClips([one, two], m => said.push(m)), [one, two], 'a phone that doesn’t say is trusted');
});

test('Android hands photos over as they are; Wayfare makes them small, once', async () => {
  await picker('android').pickPhotos(true, undefined, { limit: 4 });
  assert.deepEqual([phone.asked[0].quality, phone.asked[0].selectionLimit], [1, 4]);
  await picker('ios').pickPhotos(true);
  assert.deepEqual([phone.asked[0].quality, phone.asked[0].selectionLimit], [0.9, 10]);
});
