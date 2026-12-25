import * as FileSystem from 'expo-file-system/legacy';
import { ShareIntentModule } from 'expo-share-intent';
import { uuid } from './id';
import { SHARED_FOLDER } from './mediaWipe';
import { originalsToReadAgain, sharedOriginals, type SharedIn, type SharedOriginal } from './shareInRules';

let originals: SharedOriginal[] = [];

/** Remembers where shared files come from (the library leaves that out). Called once, before the first screen. */
export function noteSharedOriginals() {
  ShareIntentModule?.addListener('onChange', event => {
    originals = sharedOriginals(event.value);
  });
}

/**
 * What another app shared, with every photo as a file of its own: those the library lost or can't open are read again
 * from the app that shares them. Never throws; a file that can't be read again stays as it came.
 */
export async function separateSharedFiles(shared: SharedIn): Promise<SharedIn> {
  const files = shared.files ?? [];
  const again = originalsToReadAgain(files, originals);
  if (!again.some(Boolean)) return shared;
  const folder = `${FileSystem.cacheDirectory}${SHARED_FOLDER}/`;
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true }).catch(() => undefined);
  const own = await Promise.all(
    files.map(async (f, i) => {
      const from = again[i];
      if (!from) return f;
      const path = `${folder}${uuid()}.${f.path.match(/\.([a-z0-9]{1,8})$/i)?.[1] ?? 'jpg'}`;
      try {
        await FileSystem.copyAsync({ from, to: path });
        return { ...f, path };
      } catch {
        return f;
      }
    })
  );
  return { ...shared, files: own };
}
