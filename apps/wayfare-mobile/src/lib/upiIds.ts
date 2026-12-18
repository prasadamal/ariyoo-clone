import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Older versions remembered UPI IDs on this phone for Settle up. UPI was removed before launch; this
 * only clears any IDs an earlier test version saved (when journals are removed from this phone).
 */
const KEY = 'wayfare_upi_ids_v1';

export async function clearUpiIds() {
  await AsyncStorage.removeItem(KEY);
}
