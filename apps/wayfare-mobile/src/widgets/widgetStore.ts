import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { EMPTY_SNAPSHOT, parseSnapshot, type WidgetSnapshot, type WidgetTrip } from './widgetView';

// A small copy of your journeys (titles and dates only) that the home-screen widgets read.
const SNAPSHOT = `${FileSystem.documentDirectory}widget-snapshot.json`;
// Which journey each "pick a journey" widget shows: { [widgetId]: tripId }.
const PICKS = `${FileSystem.documentDirectory}widget-picks.json`;

async function readText(path: string) {
  try {
    return await FileSystem.readAsStringAsync(path);
  } catch {
    return null;
  }
}

export async function readSnapshot(): Promise<WidgetSnapshot> {
  return parseSnapshot(await readText(SNAPSHOT));
}

export async function readPicks(): Promise<Record<string, string>> {
  try {
    const v = JSON.parse((await readText(PICKS)) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export async function savePick(widgetId: number, tripId: string | null) {
  const picks = await readPicks();
  if (tripId) picks[String(widgetId)] = tripId;
  else delete picks[String(widgetId)];
  await FileSystem.writeAsStringAsync(PICKS, JSON.stringify(picks));
}

/** Draws the home-screen widgets again. Android only: the widget library is loaded here, when it's needed. */
export async function redrawHomeWidgets() {
  const { redrawWidgets } = await import('./redraw');
  await redrawWidgets();
}

/** Saves the journeys for the widgets and redraws any on the home screen (Android and iPhone). */
export async function refreshWidgets(trips: WidgetTrip[], pins: string[]) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  const snap: WidgetSnapshot = {
    trips: trips.map(t => ({ id: t.id, title: t.title, status: t.status, starts_on: t.starts_on, ends_on: t.ends_on, updated_at: t.updated_at ?? null })),
    pins,
    savedAt: new Date().toISOString(),
  };
  if (Platform.OS === 'ios') {
    const { updateIosWidgets } = await import('../lib/iosWidgets');
    return updateIosWidgets(snap);
  }
  await FileSystem.writeAsStringAsync(SNAPSHOT, JSON.stringify(snap));
  await redrawHomeWidgets();
}

/** Signing out or wiping the phone: the widgets forget your journeys. */
export async function clearWidgets() {
  if (Platform.OS === 'ios') {
    const { updateIosWidgets } = await import('../lib/iosWidgets');
    return updateIosWidgets(null);
  }
  if (Platform.OS !== 'android') return;
  await FileSystem.writeAsStringAsync(SNAPSHOT, JSON.stringify(EMPTY_SNAPSHOT)).catch(() => undefined);
  await FileSystem.deleteAsync(PICKS, { idempotent: true }).catch(() => undefined);
  await redrawHomeWidgets().catch(() => undefined);
}
