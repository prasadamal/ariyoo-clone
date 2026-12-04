import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { base64ToBytes, EXIF_READ_BYTES, readJpegExif } from '../jpegExif';
import { exifTakenAt } from '../photoTime';
import { journeyForDay } from '../shareInRules';

const PHOTOS = path.resolve(__dirname, '../../../e2e/fixtures/photos');
const head = (name: string) => new Uint8Array(readFileSync(path.join(PHOTOS, name)).subarray(0, EXIF_READ_BYTES));

test('a camera photo says when it was taken', () => {
  const exif = readJpegExif(head('camera-portrait.jpg'));
  assert.equal(exif?.DateTimeOriginal, '2026:08:14 07:12:30');
  const at = exifTakenAt(exif, new Date(2026, 11, 4));
  assert.ok(at);
  const d = new Date(at!);
  assert.deepEqual([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()], [2026, 8, 14, 7, 12]);
});

test('photos without a taken time, and files that are not JPEGs, give nothing (and never throw)', () => {
  assert.equal(readJpegExif(head('panorama.jpg')), null);
  for (const f of ['screenshot.png', 'photo.webp', 'animated.gif', 'iphone.heic', 'photo.avif']) assert.equal(readJpegExif(head(f)), null, f);
  assert.equal(readJpegExif(new Uint8Array([])), null);
  // Cut off in the middle of the EXIF block.
  assert.equal(readJpegExif(head('camera-portrait.jpg').subarray(0, 40)), null);
  // Random bytes after a JPEG start.
  const junk = new Uint8Array(4096).map((_, i) => (i * 7919) & 255);
  junk[0] = 0xff;
  junk[1] = 0xd8;
  assert.doesNotThrow(() => readJpegExif(junk));
});

test('base64 from the file system decodes to the same bytes', () => {
  const bytes = head('camera-portrait.jpg').subarray(0, 3000);
  for (const n of [3000, 2999, 2998]) {
    const part = bytes.subarray(0, n);
    assert.deepEqual(base64ToBytes(Buffer.from(part).toString('base64')), part);
  }
  assert.deepEqual(base64ToBytes(Buffer.from(bytes).toString('base64').replace(/(.{76})/g, '$1\n')), bytes);
});

test('a shared photo goes to the journey it was taken on', () => {
  const trips = [
    { id: 'diary', title: 'Diary', status: 'active', starts_on: '2026-01-01', ends_on: null, trip_type: 'everyday' },
    { id: 'india', title: 'India', status: 'active', starts_on: '2026-08-01', ends_on: '2026-08-31' },
    { id: 'goa', title: 'Goa weekend', status: 'completed', starts_on: '2026-08-14', ends_on: '2026-08-16' },
    { id: 'now', title: 'On the road', status: 'active', starts_on: '2026-11-20', ends_on: null },
    { id: 'plan', title: 'Someday', status: 'active', starts_on: null, ends_on: null },
  ];
  assert.equal(journeyForDay(trips, '2026-08-15', '2026-12-04')?.id, 'goa');
  assert.equal(journeyForDay(trips, '2026-08-20', '2026-12-04')?.id, 'india');
  assert.equal(journeyForDay(trips, '2026-12-01', '2026-12-04')?.id, 'now');
  assert.equal(journeyForDay(trips, '2026-05-01', '2026-12-04'), null);
  assert.equal(journeyForDay(trips, null, '2026-12-04'), null);
});
