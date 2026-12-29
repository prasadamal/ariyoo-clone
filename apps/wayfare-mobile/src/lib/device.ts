/** What a browser runs on, from what it says about itself. iPads ask for the computer's page; their touch screen gives them away. */
export function kindOfDevice(browser: { userAgent: string; maxTouchPoints?: number }): 'phone' | 'computer' {
  return /Android|iPhone|iPad|iPod/.test(browser.userAgent) || (/Macintosh/.test(browser.userAgent) && (browser.maxTouchPoints ?? 0) > 1) ? 'phone' : 'computer';
}

/** "Saved on this phone only": the word for it. The Android and iPhone apps are always on a phone; a browser may be on a computer. */
const inBrowser = typeof document !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string';
export const DEVICE = inBrowser ? kindOfDevice(navigator) : 'phone';

/** Where covers and clips can be kept before journals are removed (keepFiles.ts): a browser can't write to the gallery. */
export const KEEP_PLACE = inBrowser ? DEVICE : 'gallery';
