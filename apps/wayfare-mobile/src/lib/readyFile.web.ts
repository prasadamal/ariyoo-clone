import { getInfoAsync, whenHere } from '../web/fileSystem';

/** The photo's address once its file is there. Says why when it isn't: it could not be opened, no room, gone. */
export async function readyFile(uri: string): Promise<string> {
  await whenHere(uri);
  if (!(await getInfoAsync(uri)).exists) throw new Error('This photo could not be opened here. Tap it to leave it out, or choose it again.');
  return uri;
}
