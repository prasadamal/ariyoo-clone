/**
 * An iPhone gives an app's private folder a new address with every app update, and when a backup is
 * put on a new phone. The photos move along, but an address saved before the move points nowhere.
 * Pure, so it can be tested without a phone.
 */
import { MEDIA_FOLDERS } from './mediaWipe';

const OURS = new RegExp(`/((?:${MEDIA_FOLDERS.join('|')})/[^/]+)$`);

/** The file's address in today's folder, or null when nothing has to change. */
export function addressAfterMove(uri: string | null | undefined, documentDir: string | null | undefined): string | null {
  if (!uri || !documentDir || !uri.startsWith('file:') || uri.startsWith(documentDir)) return null;
  const ours = OURS.exec(uri);
  return ours ? `${documentDir}${ours[1]}` : null;
}
