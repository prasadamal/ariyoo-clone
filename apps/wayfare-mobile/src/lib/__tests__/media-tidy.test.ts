import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filesToDelete, keysInUse, mediaKey, sweepUnusedMedia, TIDY_GRACE_MS, unusedFiles, type TidyFs } from '../mediaTidy';

const DOC = 'file:///data/user/0/app.ariyoo.wayfare/files/';
const NOW = Date.UTC(2026, 11, 4, 12);
const OLD = NOW - 2 * TIDY_GRACE_MS;

test('a file is known by its folder and name, whichever way its path was written', () => {
  assert.equal(mediaKey(`${DOC}journal/abc.jpg`), 'journal/abc.jpg');
  assert.equal(mediaKey('file:///data/data/app.ariyoo.wayfare/files/journal/abc.jpg'), 'journal/abc.jpg');
  assert.equal(mediaKey(`${DOC}covers/x%20y.jpg`), 'covers/x y.jpg');
  assert.equal(mediaKey(`${DOC}covers/100%.jpg`), 'covers/100%.jpg');
  // Not one of the app's media folders: never the sweep's business.
  assert.equal(mediaKey('content://media/external/images/media/42'), null);
  assert.equal(mediaKey(`${DOC}widget-snapshot.json`), null);
  assert.equal(mediaKey(''), null);
  assert.equal(mediaKey(null), null);
});

test('a clip keeps its still frame', () => {
  const inUse = keysInUse([`${DOC}video/clip1.mp4`]);
  assert.ok(inUse.has('video/clip1.mp4'));
  assert.ok(inUse.has('video/clip1.thumb.jpg'));
});

test('only old files nothing points at are swept', () => {
  const inUse = keysInUse([`${DOC}journal/kept.jpg`, `${DOC}covers/cover.jpg`]);
  const files = [
    { folder: 'journal', name: 'kept.jpg', modifiedMs: OLD },
    { folder: 'journal', name: 'gone.jpg', modifiedMs: OLD },
    { folder: 'journal', name: 'saving-now.jpg', modifiedMs: NOW - 1000 },
    { folder: 'covers', name: 'cover.jpg', modifiedMs: OLD },
    { folder: 'covers', name: 'never-used.jpg', modifiedMs: OLD },
    { folder: 'voice', name: 'no-time.m4a', modifiedMs: null },
  ];
  assert.deepEqual(unusedFiles(files, inUse, NOW).map(f => `${f.folder}/${f.name}`), ['journal/gone.jpg', 'covers/never-used.jpg']);
});

test('the sweep deletes only unused files, and a failing phone call never stops it', async () => {
  const disk: Record<string, { mtime: number }> = {
    [`${DOC}journal/kept.jpg`]: { mtime: OLD / 1000 },
    [`${DOC}journal/gone.jpg`]: { mtime: OLD / 1000 },
    [`${DOC}voice/gone.m4a`]: { mtime: OLD / 1000 },
    [`${DOC}video/clip.mp4`]: { mtime: OLD / 1000 },
    [`${DOC}video/clip.thumb.jpg`]: { mtime: OLD / 1000 },
  };
  const deleted: string[] = [];
  const fs: TidyFs = {
    readDirectoryAsync: async dir => {
      if (dir.endsWith('covers/')) throw new Error('no such folder');
      return Object.keys(disk).filter(k => k.startsWith(dir)).map(k => k.slice(dir.length));
    },
    getInfoAsync: async uri => (disk[uri] ? { exists: true, modificationTime: disk[uri].mtime } : { exists: false }),
    deleteAsync: async uri => {
      deleted.push(uri);
    },
  };
  const n = await sweepUnusedMedia(fs, DOC, [`${DOC}journal/kept.jpg`, `${DOC}video/clip.mp4`], NOW);
  assert.equal(n, 2);
  assert.deepEqual(deleted.sort(), [`${DOC}journal/gone.jpg`, `${DOC}voice/gone.m4a`]);
  assert.equal(await sweepUnusedMedia(fs, null, [], NOW), 0);
});

test('deleting rows deletes their own files, unless another row still uses them', () => {
  const removed = [`${DOC}journal/a.jpg`, `${DOC}journal/shared.jpg`, `${DOC}video/c.mp4`, '', null, 'content://media/external/images/media/9'];
  const still = [`${DOC}journal/shared.jpg`];
  assert.deepEqual(filesToDelete(removed, still), [`${DOC}journal/a.jpg`, `${DOC}video/c.mp4`, `${DOC}video/c.thumb.jpg`]);
});
