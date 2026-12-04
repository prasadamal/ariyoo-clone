/**
 * The "when it was taken" details a camera writes into a JPEG (EXIF), read from the start of the
 * file. Photos shared in from another app arrive as files, without the photo picker's EXIF, so
 * this lets them land on the day they were taken. Pure: unit-tested with real files.
 */

/** Enough of the file for the EXIF block, which sits at the very start of a JPEG. */
export const EXIF_READ_BYTES = 128 * 1024;

const TAGS: Record<number, string> = {
  0x0132: 'DateTime',
  0x9003: 'DateTimeOriginal',
  0x9004: 'DateTimeDigitized',
  0x9010: 'OffsetTime',
  0x9011: 'OffsetTimeOriginal',
};
const EXIF_IFD = 0x8769;

/** The date and time fields of a JPEG's EXIF, or null when it has none (or isn't a JPEG). Never throws. */
export function readJpegExif(bytes: Uint8Array): Record<string, string> | null {
  try {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let p = 2;
    while (p + 4 <= bytes.length) {
      if (bytes[p] !== 0xff) return null;
      const marker = bytes[p + 1];
      // Start of the picture itself: no EXIF before it.
      if (marker === 0xda || marker === 0xd9) return null;
      const size = (bytes[p + 2] << 8) | bytes[p + 3];
      if (size < 2) return null;
      if (marker === 0xe1 && ascii(bytes, p + 4, 6) === 'Exif\0\0') return readTiff(bytes, p + 10, Math.min(bytes.length, p + 2 + size));
      p += 2 + size;
    }
    return null;
  } catch {
    return null;
  }
}

function ascii(b: Uint8Array, at: number, n: number) {
  let s = '';
  for (let i = 0; i < n && at + i < b.length; i++) s += String.fromCharCode(b[at + i]);
  return s;
}

function readTiff(b: Uint8Array, start: number, end: number): Record<string, string> | null {
  const order = ascii(b, start, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const le = order === 'II';
  const u16 = (o: number) => {
    const a = start + o;
    if (a + 2 > end) throw new Error('outside');
    return le ? b[a] | (b[a + 1] << 8) : (b[a] << 8) | b[a + 1];
  };
  const u32 = (o: number) => {
    const a = start + o;
    if (a + 4 > end) throw new Error('outside');
    return le ? (b[a] | (b[a + 1] << 8) | (b[a + 2] << 16) | (b[a + 3] << 24)) >>> 0 : ((b[a] << 24) | (b[a + 1] << 16) | (b[a + 2] << 8) | b[a + 3]) >>> 0;
  };
  if (u16(2) !== 42) return null;
  const out: Record<string, string> = {};
  const readIfd = (offset: number, depth: number) => {
    const count = u16(offset);
    if (count > 500) return;
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12;
      const tag = u16(e);
      const type = u16(e + 2);
      const n = u32(e + 4);
      if (tag === EXIF_IFD && depth === 0) {
        readIfd(u32(e + 8), 1);
      } else if (TAGS[tag] && type === 2 && n > 0 && n < 64) {
        // Text up to 4 bytes sits in the entry itself; longer text is elsewhere.
        const at = n <= 4 ? e + 8 : u32(e + 8);
        if (start + at + n > end) continue;
        out[TAGS[tag]] = ascii(b, start + at, n).replace(/\0+$/, '').trim();
      }
    }
  };
  readIfd(u32(4), 0);
  return Object.keys(out).length ? out : null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 (what the file system hands back) → bytes. Ignores anything that isn't base64. */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i + 1 < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : 0) << 6) | (i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : 0);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length && o < out.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length && o < out.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}
