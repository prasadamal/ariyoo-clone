import * as FileSystem from 'expo-file-system/legacy';
import { filesToDelete, sweepOldCopies, sweepUnusedMedia } from './mediaTidy';
import { ON_WEB } from './onTheWeb';

/** Deletes the files of rows just removed that nothing else uses. Never throws. */
export async function deleteUnusedFiles(removed: (string | null | undefined)[], stillUsed: () => Promise<string[]>) {
  try {
    const candidates = removed.filter(Boolean);
    if (!candidates.length) return;
    for (const uri of filesToDelete(candidates, await stillUsed())) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
    }
  } catch {
    // best effort: the sweep at the next launch tries again
  }
}

let swept = false;

/** Once per launch: deletes media files nothing points at any more. Never throws. */
export async function sweepUnusedMediaOnce(inUse: () => Promise<string[]>) {
  if (swept) return 0;
  swept = true;
  try {
    // If the database can't be read, nothing is deleted.
    const uris = await inUse();
    const removed = await sweepUnusedMedia(FileSystem, FileSystem.documentDirectory, uris);
    return removed + (ON_WEB ? await sweepOldCopies(FileSystem, FileSystem.cacheDirectory, uris) : 0);
  } catch {
    return 0;
  }
}
