/**
 * A photo for a moment is kept smaller than the camera took it. In a browser that is done right after it was picked
 * (src/web/readyPhotos.ts), not at Save: with thirty photos, Save took minutes on an iPhone. Such a file says so in its name,
 * also after the page was closed and opened again, and the journal takes it as it is.
 */
export const JOURNAL_PHOTO = { edge: 1600, quality: 0.72 } as const;

const MARK = 'ready-';
export const readyName = (id: string) => `${MARK}${id}.jpg`;
export const isReadyPhoto = (uri: string) => /\/ready-[^/]+\.jpg$/.test(uri);

const starts = (b: Uint8Array, at: number, bytes: number[]) => bytes.every((v, i) => b[at + i] === v);
/** JPEG, PNG, GIF or WebP, by its first bytes: every browser opens those. Others (HEIC) have to be tried. */
export const everyBrowserOpens = (b: Uint8Array): boolean =>
  starts(b, 0, [0xff, 0xd8, 0xff]) || starts(b, 0, [0x89, 0x50, 0x4e, 0x47]) || starts(b, 0, [0x47, 0x49, 0x46, 0x38]) || (starts(b, 0, [0x52, 0x49, 0x46, 0x46]) && starts(b, 8, [0x57, 0x45, 0x42, 0x50]));
