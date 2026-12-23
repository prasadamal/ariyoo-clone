import AsyncStorage from '@react-native-async-storage/async-storage';

const GUEST_KEY = 'wayfare_guest_mode_v1';

/**
 * Journaling without an account. New people sign in (since 23 Dec 2026 nothing in the app switches
 * this on). Phones that chose it before keep their journal open, and signing in ends it.
 */
export async function isGuestMode() {
  return (await AsyncStorage.getItem(GUEST_KEY)) === '1';
}

export async function endGuestMode() {
  await AsyncStorage.removeItem(GUEST_KEY);
}
