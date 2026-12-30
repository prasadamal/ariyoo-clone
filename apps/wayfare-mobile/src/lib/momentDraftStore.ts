import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { parseMomentDraft, type MomentDraft } from './momentDraft';
import { parseMomentSort, sortFiles, type MomentSort } from './momentSort';

/** Moments being written, one per journey, on this phone only (see momentDraft). */
const PREFIX = 'wayfare_moment_draft_v1_';
/** Photos being sorted into several moments, one lot per journey (see momentSort). */
const SORT_PREFIX = 'wayfare_moment_sort_v1_';

export async function saveMomentDraft(tripId: string, draft: Omit<MomentDraft, 'savedAt'>) {
  await AsyncStorage.setItem(PREFIX + tripId, JSON.stringify({ ...draft, savedAt: Date.now() }));
}

export async function loadMomentDraft(tripId: string): Promise<MomentDraft | null> {
  return parseMomentDraft(await AsyncStorage.getItem(PREFIX + tripId));
}

export async function clearMomentDraft(tripId: string) {
  await AsyncStorage.removeItem(PREFIX + tripId);
}

/** Every moment waiting to be finished, the latest first. */
export async function listMomentDrafts(): Promise<{ tripId: string; draft: MomentDraft }[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(PREFIX));
  const found = await Promise.all(keys.map(async k => ({ tripId: k.slice(PREFIX.length), draft: await loadMomentDraft(k.slice(PREFIX.length)) })));
  return found
    .filter((f): f is { tripId: string; draft: MomentDraft } => f.draft != null)
    .sort((a, b) => b.draft.savedAt - a.draft.savedAt);
}

export async function saveMomentSort(tripId: string, sort: MomentSort) {
  await AsyncStorage.setItem(SORT_PREFIX + tripId, JSON.stringify({ ...sort, savedAt: Date.now() }));
}

export async function loadMomentSort(tripId: string) {
  return parseMomentSort(await AsyncStorage.getItem(SORT_PREFIX + tripId));
}

export async function clearMomentSort(tripId: string) {
  await AsyncStorage.removeItem(SORT_PREFIX + tripId);
}

/** Photos waiting to be sorted, the latest first. */
export async function listMomentSorts(): Promise<{ tripId: string; sort: MomentSort & { savedAt: number } }[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(SORT_PREFIX));
  const found = await Promise.all(keys.map(async k => ({ tripId: k.slice(SORT_PREFIX.length), sort: await loadMomentSort(k.slice(SORT_PREFIX.length)) })));
  return found
    .filter((f): f is { tripId: string; sort: MomentSort & { savedAt: number } } => f.sort != null)
    .sort((a, b) => b.sort.savedAt - a.sort.savedAt);
}

/** Voice notes and photos only an unsaved moment points at: the clean-up at launch leaves them. */
export async function momentDraftFiles(): Promise<string[]> {
  const [drafts, sorts] = await Promise.all([listMomentDrafts(), listMomentSorts()]);
  return [...drafts.flatMap(({ draft }) => [...draft.voices, ...draft.photos].map(f => f.uri)), ...sorts.flatMap(({ sort }) => sortFiles(sort))];
}

/** Removing journals from the phone removes these too. */
export async function clearMomentDrafts() {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(PREFIX) || k.startsWith(SORT_PREFIX));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

/** Whether a photo or voice note is still on this phone (Android empties the picker's folder when space runs out). */
export async function fileStillHere(uri: string): Promise<boolean> {
  return (await FileSystem.getInfoAsync(uri).catch(() => null))?.exists ?? false;
}
