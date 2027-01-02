/**
 * The phone's share window, from a browser. On an iPhone it sometimes never says that it was put away: whatever waited for
 * it then waited for ever ("Stop sharing" kept loading and couldn't be pressed). So the window also counts as gone once
 * somebody touches the page, which lies behind it, or comes back to the page from another app.
 */
import { showDialog } from './dialog';

/** One that never answered: until Wayfare is opened anew, this browser may refuse to open another. */
let unanswered = 0;

export function openShareSheet(what: ShareData): Promise<void> {
  return new Promise((resolve, reject) => {
    let over = false;
    const end = (finish: () => void) => {
      if (over) return;
      over = true;
      window.removeEventListener('pointerdown', gone, true);
      document.removeEventListener('visibilitychange', back);
      finish();
    };
    const gone = () => {
      if (over) return;
      unanswered++;
      end(resolve);
    };
    const back = () => {
      if (document.visibilityState === 'visible') gone();
    };
    const answered = () => {
      if (over) unanswered--;
    };
    window.addEventListener('pointerdown', gone, true);
    document.addEventListener('visibilitychange', back);
    navigator.share(what).then(
      () => {
        answered();
        end(resolve);
      },
      (error: unknown) => {
        answered();
        end(() => reject(error));
      }
    );
  });
}

/** The browser refuses a new share window because of an earlier one that never answered, not because one is open. */
export const stuck = (error: unknown) => (error as Error)?.name === 'InvalidStateError' && unanswered > 0;

type Content = { message?: string; title?: string; url?: string };
type Result = { action: 'sharedAction' | 'dismissedAction' };
const SHARED: Result = { action: 'sharedAction' };
const DISMISSED: Result = { action: 'dismissedAction' };

/** Where there is no share window (most computers), or it doesn't open: the words to copy, never a dead button. */
async function copyInstead(text: string): Promise<Result> {
  const which = await showDialog('Copy and send it', text, [{ text: 'Close', style: 'cancel' }, { text: 'Copy' }], true);
  if (which !== 1) return DISMISSED;
  const copied = await Promise.resolve(navigator.clipboard?.writeText(text)).then(() => Boolean(navigator.clipboard), () => false);
  await showDialog(copied ? 'Copied' : 'Not copied', copied ? 'Paste it into a message.' : 'This browser doesn’t allow it. Take a screenshot, or write the link down.', [{ text: 'OK' }], true);
  return copied ? SHARED : DISMISSED;
}

/** React Native's Share.share in a browser (start.ts). Like there, putting the window away is no error. */
export async function shareText(content: Content): Promise<Result> {
  const text = [content.message, content.url].filter(Boolean).join('\n');
  const what: ShareData = { title: content.title, text: content.message, url: content.url };
  if (!navigator.share) return copyInstead(text);
  try {
    await openShareSheet(what);
    return SHARED;
  } catch (error) {
    const name = (error as Error)?.name;
    if (name === 'AbortError' || (name === 'InvalidStateError' && !stuck(error))) return DISMISSED;
    // Browsers open it only shortly after a tap, and finding the place or making the link took longer: tap once more.
    if (name === 'NotAllowedError') {
      const which = await showDialog('Ready to share', undefined, [{ text: 'Not now', style: 'cancel' }, { text: 'Share' }], true);
      if (which !== 1) return DISMISSED;
      return openShareSheet(what).then(() => SHARED, (again: Error) => (again?.name === 'AbortError' ? DISMISSED : copyInstead(text)));
    }
    return copyInstead(text);
  }
}
