import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Platform } from 'react-native';

const KEY = 'wayfare_review_asked_v1';

/**
 * Google Play's own "Rate this app" card (or the App Store's), shown at most once per install, right
 * after someone completes a journey and sees its recap: a happy moment, never in the middle of a task.
 * The store decides whether the card actually appears (it limits how often), and never says whether
 * the person rated, so nothing here depends on the outcome.
 */
export async function maybeAskForReview(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (await AsyncStorage.getItem(KEY)) return;
    if (!(await StoreReview.isAvailableAsync()) || !(await StoreReview.hasAction())) return;
    await AsyncStorage.setItem(KEY, new Date().toISOString());
    await StoreReview.requestReview();
  } catch {
    // Not available on this phone or store: nothing to show.
  }
}
