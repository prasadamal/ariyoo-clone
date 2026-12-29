/**
 * When a video clip was recorded. Phones write it (in world time) into the clip's own index, "moov"
 * → "mvhd", which sits before or after the pictures themselves. Pure apart from `read`, which hands
 * over a piece of the file: only the index's first lines are read, never the whole clip.
 */
export type ReadPiece = (position: number, length: number) => Promise<Uint8Array>;

/** From 1 January 1904, where these files count from, to 1970, in seconds. */
const FROM_1904 = 2_082_844_800;
/** Clips have a handful of parts; a broken file must not be walked for ever. */
const MAX_PARTS = 64;

const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const u64 = (b: Uint8Array, at: number) => u32(b, at) * 2 ** 32 + u32(b, at + 4);
const name = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** The part called `wanted` between `from` and `to`: where its content starts and where it ends. */
async function find(read: ReadPiece, wanted: string, from: number, to: number): Promise<{ start: number; end: number } | null> {
  let at = from;
  for (let i = 0; i < MAX_PARTS && at + 8 <= to; i++) {
    const head = await read(at, 16);
    if (head.length < 8) return null;
    let size = u32(head, 0);
    let header = 8;
    if (size === 1) {
      if (head.length < 16) return null;
      size = u64(head, 8);
      header = 16;
    } else if (size === 0) size = to - at; // the last part: up to the end of the file
    if (size < header) return null;
    if (name(head, 4) === wanted) return { start: at + header, end: Math.min(at + size, to) };
    at += size;
  }
  return null;
}

/** The time in the clip as ISO text; null when it has none, or one that can't be true. Never throws. */
export async function videoRecordedAt(read: ReadPiece, fileSize: number, now = new Date()): Promise<string | null> {
  try {
    const moov = await find(read, 'moov', 0, fileSize);
    const mvhd = moov ? await find(read, 'mvhd', moov.start, moov.end) : null;
    if (!mvhd) return null;
    const b = await read(mvhd.start, 12);
    if (b.length < 12) return null;
    const at = new Date(((b[0] === 1 ? u64(b, 4) : u32(b, 4)) - FROM_1904) * 1000);
    if (Number.isNaN(at.getTime()) || at.getUTCFullYear() < 1990) return null;
    // A few minutes ahead is a clock difference; more is a wrong clock (as for photos).
    if (at.getTime() > now.getTime() + 5 * 60_000) return null;
    return at.toISOString();
  } catch {
    return null;
  }
}
