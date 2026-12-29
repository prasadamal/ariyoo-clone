import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPieces, PIECE_BYTES, piecesOf, touched } from '../pieces';

const filled = (size: number) => {
  const data = new ArrayBuffer(size);
  new Uint8Array(data).forEach((_, i, all) => (all[i] = (i * 7 + Math.floor(i / 251)) % 256));
  return data;
};

test('which pieces a write lies in', () => {
  assert.deepEqual(touched(0, 1), [0]);
  assert.deepEqual(touched(0, PIECE_BYTES), [0]);
  assert.deepEqual(touched(PIECE_BYTES - 1, 2), [0, 1]);
  assert.deepEqual(touched(PIECE_BYTES * 2, 4096), [2]);
  assert.deepEqual(touched(500, 0), []);
});

test('a file cut in pieces and put together again is the same file', () => {
  for (const size of [0, 1, 4096, PIECE_BYTES, PIECE_BYTES + 1, PIECE_BYTES * 3 + 777]) {
    const data = filled(size);
    const pieces = piecesOf(data, size, touched(0, size));
    assert.equal(pieces.length, Math.ceil(size / PIECE_BYTES));
    assert.deepEqual(new Uint8Array(applyPieces(pieces, size)), new Uint8Array(data));
  }
});

test('nothing behind the end of the file is kept or put back', () => {
  const data = filled(PIECE_BYTES * 3);
  // The file was made shorter: its memory is still the old length.
  const pieces = piecesOf(data, PIECE_BYTES + 10, [0, 1, 2]);
  assert.deepEqual(pieces.map(p => [p.number, p.bytes.byteLength]), [[0, PIECE_BYTES], [1, 10]]);
  assert.equal(applyPieces([{ number: 1, bytes: new Uint8Array(PIECE_BYTES).fill(9) }], PIECE_BYTES + 3).byteLength, PIECE_BYTES + 3);
});

test('the pieces are copies: writing on doesn\'t change what is being saved', () => {
  const data = filled(100);
  const [piece] = piecesOf(data, 100, [0]);
  const before = piece.bytes[5];
  new Uint8Array(data)[5] = before + 1;
  assert.equal(piece.bytes[5], before);
});
