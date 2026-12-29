import assert from 'node:assert/strict';
import test from 'node:test';
import { bytesToBase64, filePiece, isKeptFile, namesIn } from '../fileRules';

const DOCS = 'https://ariyoo.app/wayfare/app/_files/documents/';

test('a folder lists what lies in it, once each', () => {
  const all = [`${DOCS}journal/a.jpg`, `${DOCS}journal/b%20c.jpg`, `${DOCS}voice/v.m4a`, `${DOCS}journal/deep/x.jpg`, `${DOCS}journal/deep/y.jpg`];
  assert.deepEqual(namesIn(all, `${DOCS}journal/`), ['a.jpg', 'b c.jpg', 'deep']);
  assert.deepEqual(namesIn(all, DOCS), ['journal', 'voice']);
  assert.deepEqual(namesIn(all, `${DOCS}covers/`), []);
});

test('a piece of a file, and all of it', async () => {
  const blob = new Blob(['0123456789']);
  assert.equal(await filePiece(blob).text(), '0123456789');
  assert.equal(await filePiece(blob, 2, 3).text(), '234');
  assert.equal(await filePiece(blob, 8).text(), '89');
  assert.equal(await filePiece(blob, undefined, 4).text(), '0123');
});

test('bytes as base64, also for a file longer than one portion', () => {
  const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31) % 256);
  assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString('base64'));
});

test('only Wayfare\'s own files count as kept here', () => {
  assert.ok(isKeptFile('file:///data/user/0/app/files/journal/a.jpg'));
  assert.ok(isKeptFile(`${DOCS}journal/a.jpg`));
  assert.ok(isKeptFile('http://localhost:4174/_files/documents/journal/a.jpg'));
  assert.ok(!isKeptFile('https://ariyoo.app/wayfare/app/_files/cache/ImagePicker/a.jpg'));
  assert.ok(!isKeptFile('https://ujtylwimukufmbungnju.supabase.co/storage/v1/object/sign/entry-media/journal/a.jpg'));
  assert.ok(!isKeptFile('https://example.com/?x=/_files/documents/journal/a.jpg'));
  assert.ok(!isKeptFile('content://media/external/images/7'));
});
