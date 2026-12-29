/**
 * The database file is kept in pieces, so that writing one line of the diary doesn't write all of it again.
 * Pure, so it can be tested without a browser (__tests__/pieces.test.ts). keptVfs.js does the saving.
 */
export const PIECE_BYTES = 32 * 1024;

export type Piece = { number: number; bytes: Uint8Array };

/** The numbers of the pieces that `length` bytes from `offset` lie in. */
export function touched(offset: number, length: number): number[] {
  if (length <= 0) return [];
  const first = Math.floor(offset / PIECE_BYTES);
  const last = Math.floor((offset + length - 1) / PIECE_BYTES);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Copies of these pieces of a file (the last one is shorter). None for a piece behind the file's end. */
export function piecesOf(data: ArrayBuffer, size: number, numbers: Iterable<number>): Piece[] {
  const out: Piece[] = [];
  for (const number of numbers) {
    const from = number * PIECE_BYTES;
    const to = Math.min(size, from + PIECE_BYTES);
    if (from < to) out.push({ number, bytes: new Uint8Array(data.slice(from, to)) });
  }
  return out;
}

/** The file put together again. A piece that is missing stays zeros, which SQLite notices. */
export function applyPieces(pieces: Piece[], size: number): ArrayBuffer {
  const data = new ArrayBuffer(size);
  const all = new Uint8Array(data);
  for (const { number, bytes } of pieces) {
    const from = number * PIECE_BYTES;
    if (from < size) all.set(bytes.subarray(0, Math.min(bytes.byteLength, size - from)), from);
  }
  return data;
}
