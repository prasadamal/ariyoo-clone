/**
 * What the browser needs before the first screen (index.js loads this only there).
 *  - The phone's questions: React Native's Alert does nothing in a browser, so dialog.ts takes its place.
 *  - The share window: one that never answers, or isn't there, must not leave a button loading or dead (shareSheet.ts).
 *  - One window at a time has the diary (openWindows.ts).
 *  - Photos and sounds before the offline helper (public/sw.js) is there to answer their addresses.
 *  - "Keep this": the browser is asked not to clear the journal when it runs low on space.
 */
import { Alert, Share } from 'react-native';
import { alert } from './dialog';
import { readFile } from './fileSystem';
import { oneWindowAtATime } from './openWindows';
import { shareText } from './shareSheet';

export function startInBrowser() {
  Alert.alert = alert;
  Share.share = shareText as typeof Share.share;
  oneWindowAtATime();
  showFilesWithoutHelper();
  void navigator.storage?.persist?.().catch(() => undefined);
}

/**
 * On the very first visit, and in private windows, no offline helper answers for _files/ addresses. A picture that didn't
 * load is then shown from the store directly. The first try is not reported to the app as a broken picture.
 */
function showFilesWithoutHelper() {
  const tried = new WeakSet<EventTarget>();
  window.addEventListener(
    'error',
    event => {
      const element = event.target;
      if (!(element instanceof HTMLImageElement || element instanceof HTMLMediaElement) || tried.has(element)) return;
      const address = element.currentSrc || element.src;
      if (!address.includes('/_files/')) return;
      tried.add(element);
      event.stopImmediatePropagation();
      readFile(address).then(
        blob => {
          element.removeAttribute('srcset');
          element.src = URL.createObjectURL(blob);
        },
        () => element.dispatchEvent(new Event('error'))
      );
    },
    true
  );
}
