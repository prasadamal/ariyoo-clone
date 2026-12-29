import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { parseMomentDraft, type MomentDraft } from './momentDraft';

/** Moments being written, one per journey, on this phone only (see momentDraft). */
const PREFIX = 'wayfare_moment_draft_v1_';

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

/** Voice notes and photos only an unsaved moment points at: the clean-up at launch leaves them. */
export async function momentDraftFiles(): Promise<string[]> {
  return (await listMomentDrafts()).flatMap(({ draft }) => [...draft.voices, ...draft.photos].map(f => f.uri));
}

/** Removing journals from the phone removes these too. */
export async function clearMomentDrafts() {
  const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(PREFIX));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

/** Whether a photo or voice note is still on this phone (Android empties the picker's folder when space runs out). */
export async function fileStillHere(uri: string): Promise<boolean> {
  return (await FileSystem.getInfoAsync(uri).catch(() => null))?.exists ?? false;
}
