import * as QuickActions from 'expo-quick-actions';
import type { RouterAction } from 'expo-quick-actions/router';
import { Platform } from 'react-native';
import { redrawHomeWidgets } from '../widgets/widgetStore';
import { createJournalGate } from './journalGate';
import { changeMark, currentMark } from './launchMark';
import { appShortcuts, judgeLaunch, type Launch } from './quickActions';

/** One at a time: a start and a tap in the same moment must not put out two different marks. */
const inTurn = createJournalGate();

/** At every start: the shortcuts on the app icon. The first time also their mark, for the widget's buttons too. */
export function putOutShortcuts() {
  return inTurn(async () => {
    if (Platform.OS !== 'android') {
      const items = appShortcuts(Platform.OS);
      if (items.length) await QuickActions.setItems<RouterAction>(items);
      return;
    }
    const known = await currentMark();
    await QuickActions.setItems<RouterAction>(appShortcuts('android', known ?? (await changeMark())));
    if (!known) await redrawHomeWidgets();
  });
}

/** The tap followed last, while this run of the app lasts, and how long after it the same one is a double tap. */
let followed: { mark?: string; at: number } | null = null;
const DOUBLE_TAP_MS = 3000;

/**
 * What to make of a tap on a shortcut or a widget button: 'new' once, 'again' for the second half of a
 * double tap, 'old' when Android hands it over again later, 'unknown' without a mark. A used mark is
 * replaced straight away, on the shortcuts and the widget, so the next real tap is new again. An iPhone
 * never hands a tap over twice.
 */
export async function takeLaunch(mark: string | undefined): Promise<Launch> {
  // In a browser any website can link here: the microphone waits for a tap in Wayfare itself.
  if (Platform.OS === 'web') return 'unknown';
  if (Platform.OS !== 'android') return 'new';
  try {
    return await inTurn(async () => {
      const launch = judgeLaunch(mark, await currentMark());
      if (launch === 'old' && followed && followed.mark === mark && Date.now() - followed.at < DOUBLE_TAP_MS) return 'again';
      if (launch === 'new') {
        followed = { mark, at: Date.now() };
        const next = await changeMark();
        void inTurn(() => Promise.allSettled([QuickActions.setItems<RouterAction>(appShortcuts('android', next)), redrawHomeWidgets()]));
      }
      return launch;
    });
  } catch {
    return 'unknown';
  }
}
