import { DEVICE } from './device';

/**
 * Removing journals from a phone must remove the files too, not just the database rows.
 * Photos, covers and voice notes live in app folders (see upload.persistFile); picker/recorder
 * copies sit in the cache. Pure so it can be tested without a device.
 */
export const MEDIA_FOLDERS = ['journal', 'covers', 'voice', 'video'] as const;
/** Our own copies of photos that other apps share into Wayfare (see sharedFiles.ts). */
export const SHARED_FOLDER = 'Shared';
/** Temporary copies made by the photo picker, image resizer, voice recorder and clip shrinker, and of shared photos. Best effort. */
export const CACHE_FOLDERS = ['ImagePicker', 'Clips', 'ImageManipulator', 'Pictures', 'Audio', 'Print', SHARED_FOLDER] as const;

export type WipeFs = {
  deleteAsync: (uri: string, opts: { idempotent: true }) => Promise<void>;
  getInfoAsync: (uri: string) => Promise<{ exists: boolean }>;
};

/** Deletes the media folders and checks they're gone. Returns the folders that are still there. */
export async function removeMediaFolders(fs: WipeFs, documentDir: string | null, cacheDir: string | null) {
  const failed: string[] = [];
  if (documentDir) {
    for (const folder of MEDIA_FOLDERS) {
      const uri = `${documentDir}${folder}/`;
      try {
        await fs.deleteAsync(uri, { idempotent: true });
        if ((await fs.getInfoAsync(uri)).exists) failed.push(folder);
      } catch {
        failed.push(folder);
      }
    }
  }
  if (cacheDir) {
    for (const folder of CACHE_FOLDERS) {
      await fs.deleteAsync(`${cacheDir}${folder}/`, { idempotent: true }).catch(() => undefined);
    }
  }
  return failed;
}

/** Runs every step, also after one that failed. How many failed. */
export async function runEach(steps: (() => Promise<unknown>)[]): Promise<number> {
  let failed = 0;
  for (const step of steps) {
    try {
      await step();
    } catch {
      failed += 1;
    }
  }
  return failed;
}

export const PARTIAL_WIPE_MESSAGE =
  `Your journals were removed, but something kept with them (a photo, a voice note or a saved contact) could not be deleted from this ${DEVICE}. Try again.`;

export type LeftoverFs = {
  readDirectoryAsync: (uri: string) => Promise<string[]>;
  getInfoAsync: (uri: string) => Promise<{ exists: boolean; modificationTime?: number; isDirectory?: boolean }>;
  deleteAsync: (uri: string, opts: { idempotent: true }) => Promise<void>;
};

/** A share sheet can still be reading the file for a while (Gmail attaches lazily), so only older copies go. */
export const LEFTOVER_AGE_MS = 60 * 60 * 1000;

/**
 * Copies made only to hand to a share sheet (route .gpx files, and journal PDFs
 * left in the cache's Print folder by older versions) would otherwise sit on the phone with the journal's words and photos inside, and so
 * would our copies of shared photos. Once per launch, the ones older than an hour are deleted. Returns how many went. Best effort: never throws.
 */
export async function clearShareLeftovers(fs: LeftoverFs, cacheDir: string | null, now = Date.now()) {
  if (!cacheDir) return 0;
  let removed = 0;
  const sweep = async (dir: string, keep: (name: string) => boolean) => {
    const names = await fs.readDirectoryAsync(dir).catch(() => [] as string[]);
    for (const name of names) {
      if (keep(name)) continue;
      const uri = `${dir}${name}`;
      try {
        const info = await fs.getInfoAsync(uri);
        if (!info.exists || info.isDirectory) continue;
        const age = now - (info.modificationTime ?? 0) * 1000;
        if (age < LEFTOVER_AGE_MS) continue;
        await fs.deleteAsync(uri, { idempotent: true });
        removed += 1;
      } catch {
        // next one
      }
    }
  };
  await sweep(`${cacheDir}Print/`, name => !name.toLowerCase().endsWith('.pdf'));
  await sweep(cacheDir, name => !name.toLowerCase().endsWith('.gpx'));
  await sweep(`${cacheDir}${SHARED_FOLDER}/`, () => false);
  return removed;
}
