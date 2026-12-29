import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearShareLeftovers, removeMediaFolders, runEach, type WipeFs } from '../mediaWipe';

function fakeFs(files: string[], opts: { stuck?: string; throws?: string } = {}) {
  const present = new Set(files);
  const fs: WipeFs = {
    async deleteAsync(uri) {
      if (opts.throws && uri.includes(opts.throws)) throw new Error('EACCES');
      if (opts.stuck && uri.includes(opts.stuck)) return;
      for (const f of [...present]) if (f.startsWith(uri)) present.delete(f);
    },
    async getInfoAsync(uri) {
      return { exists: [...present].some(f => f.startsWith(uri)) };
    },
  };
  return { fs, present };
}

const doc = 'file:///data/app/files/';
const cache = 'file:///data/app/cache/';
const all = [
  `${doc}journal/m1.jpg`, `${doc}covers/c1.jpg`, `${doc}voice/v1.m4a`,
  `${cache}ImagePicker/p.jpg`, `${cache}Audio/r.m4a`, `${doc}SQLite/wayfare.db`,
];

test('removes photos, covers, voice notes and picker copies, nothing else', async () => {
  const { fs, present } = fakeFs(all);
  assert.deepEqual(await removeMediaFolders(fs, doc, cache), []);
  assert.deepEqual([...present], [`${doc}SQLite/wayfare.db`]);
});

test('reports folders that could not be deleted, so the user can retry', async () => {
  const stuck = fakeFs(all, { stuck: '/voice/' });
  assert.deepEqual(await removeMediaFolders(stuck.fs, doc, cache), ['voice']);
  const throws = fakeFs(all, { throws: '/journal/' });
  assert.deepEqual(await removeMediaFolders(throws.fs, doc, cache), ['journal']);
});

test('cache failures are best effort and never block', async () => {
  const { fs } = fakeFs(all, { throws: 'ImagePicker' });
  assert.deepEqual(await removeMediaFolders(fs, doc, cache), []);
});

test('second run after a partial failure succeeds (idempotent)', async () => {
  const { fs } = fakeFs(all);
  await removeMediaFolders(fs, doc, cache);
  assert.deepEqual(await removeMediaFolders(fs, doc, cache), []);
});

test('share leftovers: old journal PDFs, route files and copies of shared photos go, fresh ones and everything else stay', async () => {
  const now = Date.UTC(2026, 11, 9, 12);
  const hourAgo = (h: number) => (now - h * 3600_000) / 1000;
  const files: Record<string, number> = {
    [`${cache}Print/old.pdf`]: hourAgo(3),
    [`${cache}Print/fresh.pdf`]: hourAgo(0.2),
    [`${cache}Print/notes.txt`]: hourAgo(5),
    [`${cache}Goa.gpx`]: hourAgo(2),
    [`${cache}photo.jpg`]: hourAgo(9),
    [`${cache}Shared/yesterday.jpg`]: hourAgo(20),
    [`${cache}Shared/just-now.jpg`]: hourAgo(0.1),
  };
  const deleted: string[] = [];
  const fs = {
    async readDirectoryAsync(dir: string) {
      return Object.keys(files).filter(f => f.startsWith(dir) && !f.slice(dir.length).includes('/')).map(f => f.slice(dir.length));
    },
    async getInfoAsync(uri: string) {
      return uri in files ? { exists: true, isDirectory: false, modificationTime: files[uri] } : { exists: false };
    },
    async deleteAsync(uri: string) {
      deleted.push(uri);
    },
  };
  assert.equal(await clearShareLeftovers(fs, cache, now), 3);
  assert.deepEqual(deleted.sort(), [`${cache}Goa.gpx`, `${cache}Print/old.pdf`, `${cache}Shared/yesterday.jpg`]);
  assert.equal(await clearShareLeftovers(fs, null, now), 0);
});

test('share leftovers never throw when the folder is missing', async () => {
  const fs = {
    readDirectoryAsync: async () => { throw new Error('ENOENT'); },
    getInfoAsync: async () => ({ exists: false }),
    deleteAsync: async () => undefined,
  };
  assert.equal(await clearShareLeftovers(fs, cache), 0);
});

test('a step that fails does not stop the ones after it, and is counted', async () => {
  const done: string[] = [];
  const step = (name: string) => async () => { done.push(name); };
  assert.equal(await runEach([step('drafts'), async () => { throw new Error('no'); }, () => { throw new Error('at once'); }, step('contacts')]), 2);
  assert.deepEqual(done, ['drafts', 'contacts']);
  assert.equal(await runEach([step('again')]), 0);
});
