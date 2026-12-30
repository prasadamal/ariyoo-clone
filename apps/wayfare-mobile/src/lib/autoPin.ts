import AsyncStorage from '@react-native-async-storage/async-storage';

/** Pin moments during journeys: on unless turned off, in Settings or with "No thanks" in the moment box. */
const KEY = 'wayfare_auto_pin_v1';
/** The moment box has said once what happens (AutoPlaceLine). */
const TOLD = 'wayfare_auto_pin_told_v1';

export async function getAutoPinEnabled(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) !== '0';
  } catch {
    return true;
  }
}

export async function setAutoPinEnabled(on: boolean) {
  await AsyncStorage.setItem(KEY, on ? '1' : '0');
}

/** Unreadable counts as not told: better said twice than never. */
export const autoPinTold = () => AsyncStorage.getItem(TOLD).then(v => v === '1', () => false);
export const setAutoPinTold = () => AsyncStorage.setItem(TOLD, '1').catch(() => undefined);
