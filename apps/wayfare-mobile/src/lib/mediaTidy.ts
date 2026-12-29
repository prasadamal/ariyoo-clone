/**
 * Photos, voice notes, clips and covers are files in the app's own folders; the database only
 * points at them. Deleting a moment or a journey removes the rows, so its files go too, and a
 * sweep at launch removes any left behind (a cover picked for a journey that was never created, a
 * replaced cover, files from before this tidy-up existed). Pure so it can be tested without a phone.
 */
import { isKeptFile } from '../web/fileRules';
import { MEDIA_FOLDERS } from './mediaWipe';

/** Files this new are never swept: a photo being saved right now isn't in the database yet. */
export const TIDY_GRACE_MS = 60 * 60 * 1000;

/**
 * "journal/abc.jpg" for a file in one of the media folders, else null. Matching on the folder and
 * name (not the whole path) keeps a file whose path was written another way ("/data/data/…" or
 * "/data/user/0/…") from looking unused.
 */
export function mediaKey(uri: string | null | undefined): string | null {
  if (!uri) return null;
  const m = /([^/]+)\/([^/?#]+)(?:[?#].*)?$/.exec(uri);
  if (!m || !(MEDIA_FOLDERS as readonly string[]).includes(m[1])) return null;
  let name = m[2];
  try {
    name = decodeURIComponent(name);
  } catch {
    // a stray % in a name: use it as written
  }
  return `${m[1]}/${name}`;
}

/** A clip's still frame ("video/abc.thumb.jpg") belongs to the clip ("video/abc.mp4"). */
function stemOf(name: string) {
  return name.replace(/\.thumb\.jpg$/i, '').replace(/\.[a-z0-9]+$/i, '');
}

/** The keys still in use, from the database's file paths (moments' media and journey covers). */
export function keysInUse(uris: (string | null | undefined)[]): Set<string> {
  const keys = new Set<string>();
  for (const uri of uris) {
    const key = mediaKey(uri);
    if (!key) continue;
    keys.add(key);
    const [folder, name] = key.split('/');
    keys.add(`${folder}/${stemOf(name)}.thumb.jpg`);
  }
  return keys;
}

export type TidyFile = { folder: string; name: string; modifiedMs: number | null };

/** The files nothing points at any more, old enough that none is being saved right now. */
export function unusedFiles(files: TidyFile[], inUse: Set<string>, nowMs: number, graceMs = TIDY_GRACE_MS): TidyFile[] {
  return files.filter(f => {
    if (inUse.has(`${f.folder}/${f.name}`)) return false;
    // No time known: keep it (better a stray file than a lost photo).
    if (f.modifiedMs == null || !Number.isFinite(f.modifiedMs)) return false;
    return nowMs - f.modifiedMs > graceMs;
  });
}

export type TidyFs = {
  readDirectoryAsync: (uri: string) => Promise<string[]>;
  getInfoAsync: (uri: string) => Promise<{ exists: boolean; modificationTime?: number }>;
  deleteAsync: (uri: string, opts: { idempotent: true }) => Promise<void>;
};

/** Deletes the unused files in the media folders. Returns how many went. Never throws. */
export async function sweepUnusedMedia(fs: TidyFs, documentDir: string | null, inUseUris: (string | null | undefined)[], nowMs = Date.now()) {
  if (!documentDir) return 0;
  const inUse = keysInUse(inUseUris);
  const files: TidyFile[] = [];
  for (const folder of MEDIA_FOLDERS) {
    const names = await fs.readDirectoryAsync(`${documentDir}${folder}/`).catch(() => [] as string[]);
    for (const name of names) {
      const info = await fs.getInfoAsync(`${documentDir}${folder}/${name}`).catch(() => null);
      // modificationTime is in seconds.
      if (info?.exists) files.push({ folder, name, modifiedMs: info.modificationTime != null ? info.modificationTime * 1000 : null });
    }
  }
  let removed = 0;
  for (const f of unusedFiles(files, inUse, nowMs)) {
    try {
      await fs.deleteAsync(`${documentDir}${f.folder}/${f.name}`, { idempotent: true });
      removed++;
    } catch {
      // best effort: tried again next launch
    }
  }
  return removed;
}

/**
 * The files of rows just deleted that no remaining row uses (two rows can share a file), plus a
 * clip's still frame. Only the app's own media files, never a gallery photo.
 */
export function filesToDelete(removedUris: (string | null | undefined)[], stillUsedUris: (string | null | undefined)[]): string[] {
  const inUse = keysInUse(stillUsedUris);
  const out: string[] = [];
  for (const uri of removedUris) {
    const key = mediaKey(uri);
    if (!uri || !key || inUse.has(key) || !isKeptFile(uri)) continue;
    out.push(uri);
    if (key.startsWith('video/')) out.push(uri.replace(/\.[a-z0-9]+$/i, '') + '.thumb.jpg');
  }
  return [...new Set(out)];
}
