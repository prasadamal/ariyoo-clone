import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { inOrder } from '../inOrder';
import { fitsInMoment, howFull, howFullSaved, roomInMoment } from '../momentLimits';
import { KEEP_FREE_MB, roomProblem } from '../videoRules';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
const MB = 1024 * 1024;
const photos = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `photo ${from + i}`);
const clips = (n: number) => Array.from({ length: n }, (_, i) => `clip ${i + 1}`);
const isClip = (p: string) => p.startsWith('clip');
const none = { photos: 0, clips: 0 };

test('a moment holds 10 photos and clips together, 3 of them clips, however they come', () => {
  assert.deepEqual(fitsInMoment([...photos(7), ...clips(3)], isClip, none), { taken: [...photos(7), ...clips(3)], said: null });
  const fourClips = fitsInMoment([...clips(4), 'photo 1'], isClip, none);
  assert.deepEqual(fourClips.taken, [...clips(3), 'photo 1'], 'the fourth clip stays out, the photo after it does not');
  assert.equal(fourClips.said, 'A moment holds up to 3 video clips.');
  const many = fitsInMoment(photos(12), isClip, none);
  assert.deepEqual(many.taken, photos(10));
  assert.match(many.said ?? '', /^Added 10 of 12: a moment holds up to 10 photos\./);
});

test('what is in a saved moment already counts: clips added twice were six', () => {
  const saved = [{ mime_type: 'video/mp4' }, { mime_type: 'video/quicktime' }, { mime_type: 'image/jpeg' }, { mime_type: null }, { mime_type: 'audio/m4a' }];
  assert.deepEqual(howFullSaved(saved), { photos: 2, clips: 2 }, 'its voice notes take no photo’s place');
  assert.equal(roomInMoment(howFullSaved(saved)), 6);
  assert.deepEqual(fitsInMoment(clips(3), isClip, howFullSaved(saved)).taken, ['clip 1']);
  assert.deepEqual(howFull([{ video: { durationMs: 1 } }, {}, {}]), { photos: 2, clips: 1 });
  // From before there was a limit.
  assert.equal(roomInMoment({ photos: 24, clips: 0 }), 0);
  assert.deepEqual(fitsInMoment(photos(2), isClip, { photos: 24, clips: 0 }).taken, []);
});

test('no clip is taken that would fill the phone', () => {
  assert.equal(roomProblem(100 * MB, (100 + KEEP_FREE_MB) * MB), null);
  assert.match(roomProblem(100 * MB, (99 + KEEP_FREE_MB) * MB) ?? '', /enough room/);
  assert.match(roomProblem(null, 10 * MB) ?? '', /enough room/, 'its size unknown, and hardly any room');
  assert.equal(roomProblem(100 * MB, null), null, 'the phone doesn’t say: tried, and a full phone says no by itself');
});

test('two photos at a time, handed on in their order', async () => {
  let now = 0;
  let most = 0;
  const done: string[] = [];
  await inOrder([30, 5, 20, 1, 1], async (ms, i) => {
    most = Math.max(most, ++now);
    await new Promise(resolve => setTimeout(resolve, ms));
    now -= 1;
    return `photo ${i}`;
  }, r => void done.push(r), 2);
  assert.deepEqual(done, ['photo 0', 'photo 1', 'photo 2', 'photo 3', 'photo 4']);
  assert.equal(most, 2);
  await inOrder([], async () => assert.fail('nothing to do'), () => assert.fail());
});

test('one that fails: those before it are kept, those after it aren’t begun', async () => {
  const begun: number[] = [];
  const done: number[] = [];
  await assert.rejects(inOrder([0, 1, 2, 3, 4], async n => {
    begun.push(n);
    await new Promise(resolve => setTimeout(resolve, 2));
    if (n === 1) throw new Error('no space left');
    return n;
  }, n => void done.push(n), 2), /no space left/);
  assert.deepEqual(done, [0]);
  assert.deepEqual(begun, [0, 1, 2], 'the third was on its way when the second failed');
});

test('every place that adds photos knows its limit and says what stays out', () => {
  const journal = read('src/features/trip/JournalTab.tsx');
  assert.equal(journal.match(/fitsInMoment\(/g)?.length, 2, 'the moment box and a saved moment');
  assert.equal(journal.match(/say: toast/g)?.length, 3);
  for (const file of ['src/features/trip/SortMoments.tsx', 'app/(tabs)/journal.tsx', 'app/post/new.tsx']) assert.match(read(file), /limit: [^\n]+[\s\S]{0,140}say: toast/, file);
  assert.match(read('src/lib/shareIn.ts'), /fitsInMoment\(good, isClip/);
});
