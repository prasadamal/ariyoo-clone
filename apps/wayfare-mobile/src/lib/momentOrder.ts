import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MomentOrder } from './tripList';

/**
 * The order someone chose for a journey's moments stays in that journey, also once it is over (the owner's wish, 2 January
 * 2027). Until then: opensNewestFirst in tripList.ts. Kept on this phone.
 */
const KEY = 'wayfare_moment_order_v1';
let chosen: Record<string, MomentOrder> = {};

/** Read as soon as Wayfare starts, so that the first journey already opens in the right order. */
export const orderRead: Promise<void> = Promise.resolve()
  .then(() => AsyncStorage.getItem(KEY))
  .then(kept => {
    const read = kept ? JSON.parse(kept) : null;
    // What was chosen since the start wins.
    if (read && typeof read === 'object' && !Array.isArray(read)) chosen = { ...read, ...chosen };
  })
  .catch(() => undefined);

export const chosenOrder = (tripId: string): MomentOrder | null => (chosen[tripId] === 'newest' || chosen[tripId] === 'oldest' ? chosen[tripId] : null);

export async function chooseOrder(tripId: string, order: MomentOrder) {
  chosen = { ...chosen, [tripId]: order };
  await orderRead;
  await AsyncStorage.setItem(KEY, JSON.stringify(chosen)).catch(() => undefined);
}

/** Removing journals from the phone removes this too. */
export async function clearMomentOrders() {
  await orderRead;
  chosen = {};
  await AsyncStorage.removeItem(KEY);
}
