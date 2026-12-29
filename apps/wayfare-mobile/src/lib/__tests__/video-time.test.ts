import assert from 'node:assert/strict';
import test from 'node:test';
import { videoRecordedAt, type ReadPiece } from '../videoTime';

const NOW = new Date('2026-12-28T12:00:00Z');
const RECORDED = '2026-12-27T17:22:04.000Z';
const since1904 = (iso: string) => Date.parse(iso) / 1000 + 2_082_844_800;

const box = (name: string, content: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + content.length, 0);
  head.write(name, 4, 'latin1');
  return Buffer.concat([head, content]);
};
const mvhd = (seconds: number, long = false) => {
  const b = Buffer.alloc(long ? 112 : 100);
  if (long) {
    b[0] = 1;
    b.writeBigUInt64BE(BigInt(seconds), 4);
  } else b.writeUInt32BE(seconds, 4);
  return box('mvhd', b);
};
const ftyp = box('ftyp', Buffer.from('isom0000isommp42', 'latin1'));

/** Hands over pieces of the file, and counts how much was read. */
const reader = (file: Buffer) => {
  const seen = { bytes: 0 };
  const read: ReadPiece = async (position, length) => {
    const piece = file.subarray(position, position + length);
    seen.bytes += piece.length;
    return new Uint8Array(piece);
  };
  return { read, seen };
};
const timeIn = (file: Buffer, now = NOW) => videoRecordedAt(reader(file).read, file.length, now);

test('a clip’s time, with the index after the pictures (a phone’s recording) or before them', async () => {
  const pictures = box('mdat', Buffer.alloc(300_000, 7));
  const index = box('moov', Buffer.concat([mvhd(since1904(RECORDED)), box('trak', Buffer.alloc(400))]));
  assert.equal(await timeIn(Buffer.concat([ftyp, pictures, index])), RECORDED);
  assert.equal(await timeIn(Buffer.concat([ftyp, index, pictures])), RECORDED);
  const { read, seen } = reader(Buffer.concat([ftyp, pictures, index]));
  await videoRecordedAt(read, 300_000 + 1000, NOW);
  assert.ok(seen.bytes < 200, `read ${seen.bytes} bytes, not the whole clip`);
});

test('large clips (a 64-bit length) and a 64-bit time are read too', async () => {
  const content = Buffer.alloc(5000, 1);
  const head = Buffer.alloc(16);
  head.writeUInt32BE(1, 0);
  head.write('mdat', 4, 'latin1');
  head.writeBigUInt64BE(BigInt(16 + content.length), 8);
  assert.equal(await timeIn(Buffer.concat([ftyp, head, content, box('moov', mvhd(since1904(RECORDED), true))])), RECORDED);
});

test('no time, an impossible one, a future one, or no clip at all: nothing, and never an error', async () => {
  assert.equal(await timeIn(Buffer.concat([ftyp, box('moov', mvhd(0))])), null, 'empty, as in many clips sent by chat');
  assert.equal(await timeIn(Buffer.concat([ftyp, box('moov', mvhd(since1904('1970-01-01T00:00:00Z')))])), null);
  assert.equal(await timeIn(Buffer.concat([ftyp, box('moov', mvhd(since1904('2027-01-03T00:00:00Z')))])), null);
  assert.equal(await timeIn(Buffer.concat([ftyp, box('moov', box('trak', Buffer.alloc(50)))])), null);
  assert.equal(await timeIn(Buffer.from('not a video at all, just words', 'latin1')), null);
  assert.equal(await timeIn(Buffer.alloc(4000)), null, 'only zeros: does not go round for ever');
  assert.equal(await timeIn(Buffer.alloc(0)), null);
  assert.equal(await videoRecordedAt(async () => { throw new Error('gone'); }, 100, NOW), null);
});
