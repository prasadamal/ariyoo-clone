import AsyncStorage from '@react-native-async-storage/async-storage';

/** Pin moments during journeys: on unless turned off in Settings. */
const KEY = 'wayfare_auto_pin_v1';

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
