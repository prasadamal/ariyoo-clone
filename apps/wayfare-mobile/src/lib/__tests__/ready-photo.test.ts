import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { COPY_AGE_MS, sweepOldCopies, type TidyFs } from '../mediaTidy';
import { everyBrowserOpens, isReadyPhoto, readyName } from '../readyPhoto';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');

test('a photo made ready in the background is known by its name, also after a reload', () => {
  assert.ok(isReadyPhoto(`https://ariyoo.app/wayfare/app/_files/documents/journal/${readyName('a-1')}`));
  assert.ok(!isReadyPhoto('file:///data/user/0/app/cache/ImagePicker/a-1.jpg'));
  assert.ok(!isReadyPhoto('https://ariyoo.app/wayfare/app/_files/documents/journal/a-1.jpg'));
});

test('only what every browser opens is trusted by its first bytes', () => {
  const b = (...n: number[]) => Uint8Array.from([...n, ...Array(16).fill(0)]);
  assert.ok(everyBrowserOpens(b(0xff, 0xd8, 0xff, 0xe1)), 'JPEG');
  assert.ok(everyBrowserOpens(b(0x89, 0x50, 0x4e, 0x47)), 'PNG');
  assert.ok(everyBrowserOpens(b(...[...'RIFF1234WEBP'].map(c => c.charCodeAt(0)))), 'WebP');
  assert.ok(!everyBrowserOpens(b(0, 0, 0, 0x18, ...[...'ftypheic'].map(c => c.charCodeAt(0)))), 'HEIC has to be tried');
  assert.ok(!everyBrowserOpens(b(...[...'RIFF1234WAVE'].map(c => c.charCodeAt(0)))) && !everyBrowserOpens(new Uint8Array()));
});

test('a browser keeps no old copies, but what an unsaved moment needs stays', async () => {
  const now = 1_800_000_000_000;
  const CACHE = 'https://x/_files/cache/';
  const files = new Map([
    [`${CACHE}ImagePicker/old.jpg`, now - COPY_AGE_MS - 1000],
    [`${CACHE}ImagePicker/draft.jpg`, now - COPY_AGE_MS * 9],
    [`${CACHE}ImagePicker/today.jpg`, now - 60_000],
    [`${CACHE}ImageManipulator/old.jpg`, now - COPY_AGE_MS * 2],
    [`${CACHE}Pictures/unknown.png`, 0],
    [`${CACHE}Other/old.bin`, now - COPY_AGE_MS * 9],
  ]);
  const store: TidyFs = {
    readDirectoryAsync: async dir => [...files.keys()].filter(f => f.startsWith(dir)).map(f => f.slice(dir.length)),
    getInfoAsync: async uri => ({ exists: files.has(uri), modificationTime: (files.get(uri) ?? 0) / 1000 }),
    deleteAsync: async uri => void files.delete(uri),
  };
  assert.equal(await sweepOldCopies(store, CACHE, [`${CACHE}ImagePicker/draft.jpg`, null], now), 2);
  assert.deepEqual([...files.keys()].map(f => f.slice(CACHE.length)), ['ImagePicker/draft.jpg', 'ImagePicker/today.jpg', 'Pictures/unknown.png', 'Other/old.bin']);
  assert.equal(await sweepOldCopies(store, null, [], now), 0);
});

test('photos for a moment are made ready from the start, others are not touched', () => {
  assert.equal(read('src/features/trip/JournalTab.tsx').match(/forMoment: true/g)?.length, 2, 'the moment box and a moment already there');
  assert.match(read('src/features/trip/SortMoments.tsx'), /forMoment: true/);
  assert.match(read('app/(tabs)/journal.tsx'), /forMoment: true/);
  for (const other of ['src/features/trip/CoverPicker.tsx', 'app/post/new.tsx', 'app/chat/[id].tsx']) assert.doesNotMatch(read(other), /forMoment/, `${other} needs the photo itself`);
});
