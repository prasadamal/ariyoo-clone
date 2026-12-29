/**
 * The browser version on the Home Screen: full screen, its own icon, and kept for good (Safari clears what a website
 * keeps after seven days without a visit, but not that of a Home Screen app).
 *
 * Chrome and Edge have a question for it, which public/register-sw.js keeps as soon as the page loads. On an iPhone the
 * person does it themselves (Share → Add to Home Screen), so the card shows those steps.
 */
import { useEffect, useState } from 'react';
import type { InstallHelp } from './installApp';

type Question = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type Shared = { installPrompt?: Question | null; installed?: boolean };
const shared = (): Shared => ((window as { wayfare?: Shared }).wayfare ??= {});

export function isStandalone(): boolean {
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  return ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches);
}

function help(): InstallHelp | null {
  if (isStandalone() || shared().installed) return null;
  if (shared().installPrompt) return 'prompt';
  const browser = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(browser) || (/Macintosh/.test(browser) && navigator.maxTouchPoints > 1)) {
    // Other apps' own browsers (Instagram, Facebook, Google) can't put anything on the Home Screen.
    return /FBAN|FBAV|Instagram|Line\/|Snapchat|LinkedInApp|GSA\//.test(browser) ? 'iphone-other-browser' : 'iphone';
  }
  return /Android/.test(browser) ? 'android' : null;
}

export function useInstallHelp(): InstallHelp | null {
  const [now, setNow] = useState(help);
  useEffect(() => {
    const look = () => setNow(help());
    window.addEventListener('wayfare-installprompt', look);
    look();
    return () => window.removeEventListener('wayfare-installprompt', look);
  }, []);
  return now;
}

/** The browser's own question. It can be asked once per visit. True after a yes. */
export async function promptInstall(): Promise<boolean> {
  const question = shared().installPrompt;
  if (!question) return false;
  shared().installPrompt = null;
  try {
    await question.prompt();
    const yes = (await question.userChoice).outcome === 'accepted';
    if (yes) shared().installed = true;
    return yes;
  } catch {
    return false;
  } finally {
    window.dispatchEvent(new Event('wayfare-installprompt'));
  }
}
