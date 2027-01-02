import * as FileSystem from 'expo-file-system/legacy';
import { stopShrinkingClips } from './clipShrink';
import { wipeLocalData, wipeLocalRows } from './localDb';
import { PARTIAL_WIPE_MESSAGE, removeMediaFolders, runEach } from './mediaWipe';
import { clearDiaryReminder } from './diaryReminder';
import { clearMomentDrafts } from './momentDraftStore';
import { clearPackingLists } from './packingListsStore';
import { clearPins } from './pins';
import { clearWidgets } from '../widgets/widgetStore';
import { refreshPackingNudges } from './packingReminders';
import { clearSafetyData } from './safety';
import { forgetSeenPictures } from './seenPictures';
import { clearAllUnsavedCopies } from './unsavedChangesStore';
import { clearUpiIds } from './upiIds';
import { clearStoryCardNotes } from './storyCard';
import { clearMomentOrders } from './momentOrder';
import { clearTripDates } from './tripDates';
import { backupFinished, resetTrackCursor } from './sync';

/** What someone wrote or chose beside their journals. If one can't be removed, that is said. */
const PERSONAL = [
  // Routes download again with the journeys on the next sync (they came back without route maps).
  resetTrackCursor,
  clearPackingLists,
  clearPins,
  clearTripDates,
  clearMomentOrders,
  // Words, photos and voice notes of a moment that was never saved.
  clearMomentDrafts,
  clearSafetyData,
  clearUpiIds,
  clearAllUnsavedCopies,
];
/** Pictures and reminders made from it, as well as the phone allows. */
const MADE_FROM_IT: (() => Promise<unknown>)[] = [
  clearWidgets,
  clearStoryCardNotes,
  () => refreshPackingNudges([]),
  clearDiaryReminder,
  forgetSeenPictures,
];

/** Every step runs, whatever happens to the others: one that failed used to leave the contacts after it. */
async function clearBeside() {
  await stopShrinkingClips();
  const failed = await runEach(PERSONAL);
  await runEach(MADE_FROM_IT);
  const folders = await removeMediaFolders(FileSystem, FileSystem.documentDirectory, FileSystem.cacheDirectory);
  if (failed || folders.length) throw new Error(PARTIAL_WIPE_MESSAGE);
}

/**
 * Removes every journal from this phone: database rows, then the photo / cover / voice files,
 * plus the personal details kept beside them (emergency contacts, SOS name, check-in, UPI IDs,
 * packing reminders, pinned journeys, a moment not saved yet), so the next person to sign in on this phone sees none of them.
 * Safe to call again after a partial failure (every step is idempotent).
 */
export async function wipeDevice() {
  await wipeLocalData(backupFinished());
  await clearBeside();
}

/** The same for a phone whose last account left no journeys, while the caller holds the journal (AuthContext). */
export async function wipeLeftovers() {
  await wipeLocalRows();
  await clearBeside();
}
