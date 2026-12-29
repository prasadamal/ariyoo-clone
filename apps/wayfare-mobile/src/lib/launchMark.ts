import AsyncStorage from '@react-native-async-storage/async-storage';
import { uuid } from './id';

/**
 * Android hands the tap that opened Wayfare over again when it reopens the app after closing it to free
 * memory. A tap on an app-icon shortcut or a widget button should count once, so they carry a mark that
 * works once (takeLaunch in appShortcuts.ts); a used one is a normal start.
 *
 * The widgets draw themselves with the app closed and need only this: keep expo-quick-actions out of
 * this file, because it reads the tap that opened the app the moment it is loaded.
 */
const KEY = 'wayfare.launch.mark.v1';

/** The mark now on the shortcuts and the widget's buttons. */
export async function currentMark(): Promise<string | null> {
  return AsyncStorage.getItem(KEY).catch(() => null);
}

export async function changeMark(): Promise<string> {
  const mark = uuid().slice(0, 8);
  await AsyncStorage.setItem(KEY, mark);
  return mark;
}
