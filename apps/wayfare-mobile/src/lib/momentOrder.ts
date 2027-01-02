import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The order of the moments on a journey's page: the newest first, until someone turns it around; then it stays that way, in
 * every journey (the owner's wish, 2 January 2027). Kept on this phone.
 */
const KEY = 'wayfare_moment_order_v1';
let newestFirst = true;
let changed = false;

/** Asked for as soon as Wayfare starts, so the first journey already opens in the right order. */
export const orderRead: Promise<boolean> = Promise.resolve()
  .then(() => AsyncStorage.getItem(KEY))
  .then(kept => {
    if (!changed) newestFirst = kept !== 'oldest';
    return newestFirst;
  })
  .catch(() => newestFirst);

export const isNewestFirst = () => newestFirst;

export async function setNewestFirst(on: boolean) {
  newestFirst = on;
  changed = true;
  await AsyncStorage.setItem(KEY, on ? 'newest' : 'oldest').catch(() => undefined);
}
