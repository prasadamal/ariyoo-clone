import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import { wipeLocalData } from './localDb';
import { PARTIAL_WIPE_MESSAGE, removeMediaFolders } from './mediaWipe';
import { clearDiaryReminder } from './diaryReminder';
import { clearMomentDrafts } from './momentDraftStore';
import { clearPackingLists } from './packingListsStore';
import { clearPins } from './pins';
import { clearWidgets } from '../widgets/widgetStore';
import { refreshPackingNudges } from './packingReminders';
import { clearSafetyData } from './safety';
import { clearAllUnsavedCopies } from './unsavedChangesStore';
import { clearUpiIds } from './upiIds';
import { clearStoryCardNotes } from './storyCard';
import { backupFinished, resetTrackCursor } from './sync';

/**
 * Removes every journal from this phone: database rows, then the photo / cover / voice files,
 * plus the personal details kept beside them (emergency contacts, SOS name, check-in, UPI IDs,
 * packing reminders, pinned journeys, a moment not saved yet), so the next person to sign in on this phone sees none of them.
 * Safe to call again after a partial failure (every step is idempotent).
 */
export async function wipeDevice() {
  await wipeLocalData(backupFinished());
  // Routes download again with the journeys on the next sync (they came back without route maps).
  await resetTrackCursor();
  await clearPackingLists().catch(() => undefined);
  await clearPins().catch(() => undefined);
  // Words, photos and voice notes of a moment that was never saved.
  await clearMomentDrafts();
  await clearWidgets().catch(() => undefined);
  await clearSafetyData().catch(() => undefined);
  await clearUpiIds().catch(() => undefined);
  await clearStoryCardNotes().catch(() => undefined);
  await clearAllUnsavedCopies().catch(() => undefined);
  await refreshPackingNudges([]);
  await clearDiaryReminder().catch(() => undefined);
  // Copies of photos seen from the cloud, kept so they open faster.
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => undefined);
  const failed = await removeMediaFolders(FileSystem, FileSystem.documentDirectory, FileSystem.cacheDirectory);
  if (failed.length) throw new Error(PARTIAL_WIPE_MESSAGE);
}
