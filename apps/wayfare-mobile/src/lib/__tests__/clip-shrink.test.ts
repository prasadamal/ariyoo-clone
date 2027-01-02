/** Clips made smaller on the phone after their moment is saved (clipShrink.ts): never at the price of the clip. */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';
import type { ClipLook } from '../videoRules';

const MB = 1024 * 1024;
const look = (more: Partial<ClipLook> = {}): ClipLook => ({ width: 1080, height: 1920, durationMs: 60_000, bitrate: 17_000_000, ...more });

/** A phone with these clips. `files`: every file's size in MB, and what it looks like. */
function phoneWith(clips: string[], files: Record<string, { mb: number; look?: ClipLook }>) {
  const phone = {
    clips, files, kept: new Map<string, string>(), state: 'active', free: 9000, shrunk: [] as [string, number, number][], stops: 0,
    whenActive: [] as ((state: string) => void)[],
    /** What the phone's video part makes of a clip. */
    makes: (async () => ({ mb: 45, look: look({ bitrate: 6_000_000 }) })) as (from: string) => Promise<{ mb: number; look?: ClipLook }>,
  };
  const file = (uri: string) => phone.files[uri];
  const standIns: Record<string, unknown> = {
    'react-native': { AppState: { get currentState() { return phone.state; }, addEventListener: (_: string, f: (state: string) => void) => { phone.whenActive.push(f); return { remove: () => phone.whenActive.splice(phone.whenActive.indexOf(f), 1) }; } } },
    '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => phone.kept.get(k) ?? null, setItem: async (k: string, v: string) => void phone.kept.set(k, v), removeItem: async (k: string) => void phone.kept.delete(k) } },
    'expo-file-system/legacy': {
      cacheDirectory: 'file:///cache/',
      getInfoAsync: async (uri: string) => (file(uri) ? { exists: true, size: file(uri).mb * MB } : { exists: false }),
      getFreeDiskStorageAsync: async () => phone.free * MB,
      moveAsync: async ({ from, to }: { from: string; to: string }) => { phone.files[to] = file(from); delete phone.files[from]; },
      deleteAsync: async (uri: string) => void delete phone.files[uri],
    },
    './localDb': { listClipsOnPhone: async () => phone.clips.map(uri => ({ id: uri.replace(/.*\/|\..*/g, ''), local_uri: uri })) },
    '../../modules/wayfare-clip': {
      WayfareClip: {
        look: async (uri: string) => { const l = file(uri)?.look; if (!l) throw new Error('unreadable'); return l; },
        shrink: async (from: string, to: string, side: number, bitrate: number) => { phone.shrunk.push([from, side, bitrate]); phone.files[to] = await phone.makes(from); return phone.files[to].mb * MB; },
        stop: async () => { phone.stops += 1; },
      },
    },
  };
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
  const module = require.resolve('../clipShrink');
  delete require.cache[module];
  try {
    return { phone, app: require(module) as typeof import('../clipShrink') };
  } finally {
    delete require.cache[module];
    loader._load = realLoad;
  }
}
const rest = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
const TRIES = 'wayfare_clip_shrink_v1';

test('a minute in Full HD goes from 130 to 45 MB under the same name, and is left alone afterwards', async () => {
  const { phone, app } = phoneWith(['file:///video/a.mp4'], { 'file:///video/a.mp4': { mb: 130, look: look() } });
  app.shrinkClipsSoon(0); await rest();
  assert.deepEqual(phone.shrunk, [['file:///video/a.mp4', 0, 6_000_000]]);
  assert.deepEqual(Object.keys(phone.files), ['file:///video/a.mp4'], 'nothing is left in the cache');
  assert.equal(phone.files['file:///video/a.mp4'].mb, 45);
  app.shrinkClipsSoon(0); await rest();
  assert.equal(phone.shrunk.length, 1);
});

test('4K becomes Full HD; a clip that is small already, or comes from an iPhone (.mov), is not touched', async () => {
  const clips = ['file:///video/big.mp4', 'file:///video/chat.mp4', 'file:///video/iphone.mov'];
  const { phone, app } = phoneWith(clips, {
    [clips[0]]: { mb: 400, look: look({ width: 3840, height: 2160, bitrate: 50_000_000 }) },
    [clips[1]]: { mb: 9, look: look({ width: 480, height: 848, bitrate: 1_200_000 }) },
    [clips[2]]: { mb: 90, look: look() },
  });
  phone.makes = async () => ({ mb: 45, look: look({ width: 1920, height: 1080 }) });
  app.shrinkClipsSoon(0); await rest();
  assert.deepEqual(phone.shrunk, [[clips[0], 1080, 6_000_000]]);
  assert.deepEqual(clips.map(c => phone.files[c].mb), [45, 9, 90]);
  assert.deepEqual([app.clipLimitMb(clips[0]), app.clipLimitMb(clips[2])], [500, 150], 'where it can be made smaller, a big one is welcome');
});

test('the clip stays when the copy is hardly smaller, cut short, or turned', async () => {
  for (const made of [{ mb: 120, look: look() }, { mb: 20, look: look({ durationMs: 31_000 }) }, { mb: 40, look: look({ width: 1920, height: 1080 }) }, { mb: 40 }, { mb: 0, look: look() }]) {
    const { phone, app } = phoneWith(['file:///video/a.mp4'], { 'file:///video/a.mp4': { mb: 130, look: look() } });
    phone.makes = async () => made;
    app.shrinkClipsSoon(0); await rest();
    assert.deepEqual([phone.shrunk.length, Object.keys(phone.files), phone.files['file:///video/a.mp4'].mb], [1, ['file:///video/a.mp4'], 130], JSON.stringify(made));
  }
});

test('a clip the phone can’t do is tried three times, at three starts, and never stands in the way of the next', async () => {
  const clips = ['file:///video/odd.mp4', 'file:///video/fine.mp4'];
  const { phone, app } = phoneWith(clips, { [clips[0]]: { mb: 130, look: look() }, [clips[1]]: { mb: 130, look: look() } });
  phone.makes = async from => { if (from === clips[0]) throw new Error('ERROR_CODE_ENCODER_INIT_FAILED'); return { mb: 45, look: look() }; };
  for (let i = 0; i < 5; i++) { app.shrinkClipsSoon(0); await rest(); }
  assert.equal(phone.shrunk.filter(s => s[0] === clips[0]).length, 3);
  assert.deepEqual(clips.map(c => phone.files[c].mb), [130, 45]);
});

test('a video part that never answers is asked once: no other clip is tried until Wayfare starts again', async () => {
  const uris = ['file:///video/a.mp4', 'file:///video/b.mp4'];
  const { phone, app } = phoneWith(uris, Object.fromEntries(uris.map(uri => [uri, { mb: 130, look: look() }])));
  phone.makes = async () => { throw Object.assign(new Error('The phone’s video part is stuck'), { code: 'ERR_CLIP_STUCK' }); };
  app.shrinkClipsSoon(0); await rest();
  app.shrinkClipsSoon(0); await rest();
  assert.deepEqual(phone.shrunk.map(([uri]) => uri), ['file:///video/a.mp4']);
  assert.deepEqual(JSON.parse(phone.kept.get(TRIES)!), { a: 1 }, 'the other clip lost no try');
  assert.deepEqual(uris.map(uri => phone.files[uri].mb), [130, 130]);
});

test('closed halfway counts as a try: it was noted before it began', async () => {
  const { phone, app } = phoneWith(['file:///video/a.mp4'], { 'file:///video/a.mp4': { mb: 130, look: look() } });
  let noted = '';
  phone.makes = async () => { noted = phone.kept.get(TRIES) ?? ''; return { mb: 45, look: look() }; };
  app.shrinkClipsSoon(0); await rest();
  assert.deepEqual(JSON.parse(noted), { a: 1 });
});

test('without room for the copy it waits, and that is no try', async () => {
  const { phone, app } = phoneWith(['file:///video/a.mp4'], { 'file:///video/a.mp4': { mb: 130, look: look() } });
  phone.free = 220;
  for (let i = 0; i < 4; i++) { app.shrinkClipsSoon(0); await rest(); }
  assert.equal(phone.shrunk.length, 0);
  phone.free = 9000;
  app.shrinkClipsSoon(0); await rest();
  assert.equal(phone.files['file:///video/a.mp4'].mb, 45);
});

test('a clip deleted while its copy is made does not come back', async () => {
  const { phone, app } = phoneWith(['file:///video/a.mp4'], { 'file:///video/a.mp4': { mb: 130, look: look() } });
  phone.makes = async () => { delete phone.files['file:///video/a.mp4']; return { mb: 45, look: look() }; };
  app.shrinkClipsSoon(0); await rest();
  assert.deepEqual(phone.files, {});
});

test('journals removed meanwhile: the removal waits for the clip, which is not written back, nor is the next one begun', async () => {
  const clips = ['file:///video/a.mp4', 'file:///video/b.mp4'];
  const { phone, app } = phoneWith(clips, { [clips[0]]: { mb: 130, look: look() }, [clips[1]]: { mb: 130, look: look() } });
  let finish!: () => void;
  phone.makes = () => new Promise(resolve => { finish = () => resolve({ mb: 45, look: look() }); });
  app.shrinkClipsSoon(0); await rest();
  let gone = false;
  const removal = app.stopShrinkingClips().then(() => { gone = true; });
  await rest();
  assert.deepEqual([phone.stops, gone], [1, false]);
  finish(); await removal;
  assert.deepEqual([phone.shrunk.length, clips.map(c => phone.files[c].mb), Object.keys(phone.files).length, phone.kept.size], [1, [130, 130], 2, 0]);
});

test('off the screen it waits for Wayfare to be opened again', async () => {
  const { phone, app } = phoneWith(['file:///video/a.mp4'], { 'file:///video/a.mp4': { mb: 130, look: look() } });
  phone.state = 'background';
  app.shrinkClipsSoon(0); await rest();
  assert.deepEqual([phone.shrunk.length, phone.whenActive.length], [0, 1]);
  app.shrinkClipsSoon(0); await rest();
  assert.equal(phone.whenActive.length, 1, 'asked twice, it still waits only once');
  phone.state = 'active';
  phone.whenActive[0]('active');
  assert.equal(phone.whenActive.length, 0);
});
