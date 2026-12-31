/**
 * Photos, voice notes, clips and covers in a browser: takes the place of expo-file-system/legacy there (metro.config.js).
 *
 * A web page has no folders, but it has a store for whole files by address (Cache Storage). Every file gets an address
 * under Wayfare's own, …/_files/documents/journal/<id>.jpg, and the offline helper (public/sw.js) answers those addresses
 * from the store. So the rest of the app uses them like files on the phone: as a picture, a sound, or something to send.
 * They never leave the browser, and the website doesn't have them.
 */
import { bytesToBase64, filePiece, namesIn } from './fileRules';

const HOME = `${globalThis.location?.origin ?? 'http://localhost'}${process.env.EXPO_PUBLIC_WEB_BASE_URL ?? ''}/_files/`;
/** The offline helper looks in the same store (public/sw.js). */
export const FILE_STORE = 'wayfare-files';

export const documentDirectory: string | null = `${HOME}documents/`;
export const cacheDirectory: string | null = `${HOME}cache/`;

export enum EncodingType {
  UTF8 = 'utf8',
  Base64 = 'base64',
}
export enum FileSystemUploadType {
  BINARY_CONTENT = 0,
  MULTIPART = 1,
}
type Encoding = { encoding?: EncodingType | 'utf8' | 'base64' };

const isOurs = (uri: string) => uri.startsWith(HOME);
const isFolder = (uri: string) => uri.endsWith('/');
const store = () => {
  if (!globalThis.caches) throw new Error('This browser doesn’t let Wayfare keep photos. Open it in Safari or Chrome, not in a private window.');
  return caches.open(FILE_STORE);
};

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic',
  m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm',
  gpx: 'application/gpx+xml', ics: 'text/calendar', json: 'application/json', txt: 'text/plain',
};
const typeFor = (uri: string, blob: Blob) => blob.type || TYPES[/\.([a-z0-9]+)$/i.exec(uri)?.[1]?.toLowerCase() ?? ''] || 'application/octet-stream';

/** Files that are still being made: their address is known already (readyPhotos.ts). */
const coming = new Map<string, Promise<void>>();
const failed = new Map<string, unknown>();
export function comesLater(uri: string, work: Promise<void>) {
  coming.set(uri, work);
  work.then(
    () => coming.delete(uri),
    error => {
      coming.delete(uri);
      // Whoever asks for the file later hears why it isn't there.
      failed.set(uri, error);
    }
  );
}
/** Settles once the file is there (or could not be made); undefined when it isn't being made. */
export const whenHere = (uri: string): Promise<void> | undefined => coming.get(uri);

/** The file behind an address: one of ours, one just picked (blob:), a picture in text (data:), or one on the web. */
export async function readFile(uri: string): Promise<Blob> {
  if (isOurs(uri)) {
    await coming.get(uri);
    if (failed.has(uri)) throw failed.get(uri);
    const hit = await (await store()).match(uri);
    if (!hit) throw new Error('This file is no longer here.');
    return hit.blob();
  }
  const answer = await fetch(uri);
  if (!answer.ok) throw new Error('This file could not be read.');
  return answer.blob();
}

/** Keeps a file under this address, in place of the one that was there. */
export async function writeFile(uri: string, blob: Blob): Promise<void> {
  const headers = { 'Content-Type': typeFor(uri, blob), 'X-Size': String(blob.size), 'X-Saved-At': String(Date.now()) };
  try {
    await (await store()).put(uri, new Response(blob, { headers }));
  } catch (error) {
    if ((error as Error)?.name === 'QuotaExceededError') throw new Error('This phone or browser has no room left for Wayfare. Free some space, then try again.');
    throw error;
  }
}

/** What the browser still lets Wayfare keep. */
export async function getFreeDiskStorageAsync(): Promise<number> {
  const { quota, usage } = (await globalThis.navigator?.storage?.estimate?.()) ?? {};
  return quota == null ? Number.MAX_SAFE_INTEGER : Math.max(0, quota - (usage ?? 0));
}

const addresses = async () => (await (await store()).keys()).map(request => request.url);

/** Folders are only the beginning of an address here: nothing to make. */
export async function makeDirectoryAsync(_uri: string, _options?: { intermediates?: boolean }): Promise<void> {}

export async function readDirectoryAsync(uri: string): Promise<string[]> {
  return namesIn(await addresses(), uri);
}

type FileInfo =
  | { exists: true; uri: string; size: number; isDirectory: boolean; modificationTime: number; md5?: string }
  | { exists: false; uri: string; isDirectory: false; size?: undefined; modificationTime?: undefined };

export async function getInfoAsync(uri: string, _options?: object): Promise<FileInfo> {
  const none: FileInfo = { exists: false, uri, isDirectory: false };
  if (isOurs(uri) && isFolder(uri)) {
    const inside = (await addresses()).some(a => a.startsWith(uri));
    return inside ? { exists: true, uri, size: 0, isDirectory: true, modificationTime: 0 } : none;
  }
  if (coming.has(uri)) return { exists: true, uri, size: 0, isDirectory: false, modificationTime: Date.now() / 1000 };
  if (isOurs(uri)) {
    const hit = await (await store()).match(uri);
    if (!hit) return none;
    return { exists: true, uri, size: Number(hit.headers.get('X-Size')) || 0, isDirectory: false, modificationTime: (Number(hit.headers.get('X-Saved-At')) || 0) / 1000 };
  }
  const blob = await readFile(uri).catch(() => null);
  return blob ? { exists: true, uri, size: blob.size, isDirectory: false, modificationTime: Date.now() / 1000 } : none;
}

export async function deleteAsync(uri: string, options: { idempotent?: boolean } = {}): Promise<void> {
  if (uri.startsWith('blob:')) return URL.revokeObjectURL(uri);
  if (!isOurs(uri)) return;
  const kept = await store();
  const gone = isFolder(uri)
    ? (await Promise.all((await addresses()).filter(a => a.startsWith(uri)).map(a => kept.delete(a)))).some(Boolean)
    : await kept.delete(uri);
  if (!gone && !options.idempotent) throw new Error('This file is no longer here.');
}

export async function copyAsync({ from, to }: { from: string; to: string }): Promise<void> {
  await writeFile(to, await readFile(from));
}

export async function moveAsync({ from, to }: { from: string; to: string }): Promise<void> {
  await copyAsync({ from, to });
  await deleteAsync(from, { idempotent: true });
}

export async function readAsStringAsync(uri: string, options: Encoding & { position?: number; length?: number } = {}): Promise<string> {
  const blob = filePiece(await readFile(uri), options.position, options.length);
  if (options.encoding === EncodingType.Base64) return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
  return blob.text();
}

export async function writeAsStringAsync(uri: string, contents: string, options: Encoding = {}): Promise<void> {
  const bytes = options.encoding === EncodingType.Base64 ? Uint8Array.from(atob(contents), c => c.charCodeAt(0)) : contents;
  await writeFile(uri, new Blob([bytes], { type: TYPES[/\.([a-z0-9]+)$/i.exec(uri)?.[1]?.toLowerCase() ?? ''] ?? '' }));
}

export async function uploadAsync(url: string, uri: string, options: { httpMethod?: string; headers?: Record<string, string>; uploadType?: FileSystemUploadType } = {}) {
  // The bytes themselves: Safari can lose a stored file halfway when it is handed over as one.
  const body = await (await readFile(uri)).arrayBuffer();
  const answer = await fetch(url, { method: options.httpMethod ?? 'POST', headers: options.headers, body });
  return { status: answer.status, body: await answer.text(), headers: Object.fromEntries(answer.headers.entries()), mimeType: answer.headers.get('content-type') };
}
