import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'wayfare.notification.opened.v1';
/** How many are remembered: Android hands over the one that opened the app, not the last one tapped since. */
const REMEMBER = 20;

type Tapped = { notification: { date: number; request: { identifier: string } } };

/** Opened in this run. The same tap can arrive twice at start-up (as the last one, and as a new one). */
const opened = new Set<string>();

async function openedBefore(): Promise<string[]> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]');
    return Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * True the first time a notification is opened. Android hands the one that opened Wayfare over again when it
 * reopens the app after closing it to free memory; that time Wayfare just starts as usual.
 */
export async function firstOpening({ notification }: Tapped): Promise<boolean> {
  // Its number alone isn't enough: a reminder uses the same one again.
  const key = `${notification.request.identifier}@${notification.date}`;
  if (opened.has(key)) return false;
  opened.add(key);
  const before = await openedBefore();
  if (before.includes(key)) return false;
  await AsyncStorage.setItem(KEY, JSON.stringify([key, ...before].slice(0, REMEMBER))).catch(() => undefined);
  return true;
}
