import * as FileSystem from 'expo-file-system/legacy';
import { filesToDelete, sweepOldCopies, sweepUnusedMedia } from './mediaTidy';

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

/**
 * The picker's and the camera's own copies of these photos and clips, once a moment has them: they'd only take up room.
 * Never a photo of the gallery. Never throws.
 */
export async function dropPickedCopies(picked: { uri: string }[]) {
  const folder = FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}ImagePicker/` : null;
  for (const { uri } of picked) if (folder && uri.startsWith(folder)) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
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
    return removed + (await sweepOldCopies(FileSystem, FileSystem.cacheDirectory, uris));
  } catch {
    return 0;
  }
}
