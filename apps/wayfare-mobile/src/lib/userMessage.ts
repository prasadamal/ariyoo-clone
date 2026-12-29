import { DEVICE } from './device';

/**
 * What to show a person when something fails. Errors from native modules, the network or the
 * database carry developer wording ("Call to function 'ExpoWebBrowser.openBrowserAsync' has been
 * rejected"); people should never see that. Known problems get a plain explanation with what to
 * do next; other technical messages give way to the screen's own fallback; messages written for
 * people (the app's own) pass through unchanged.
 */

const KNOWN: { test: RegExp; text: string }[] = [
  {
    // Android with no browser turned on: Google sign-in and links open in a browser.
    test: /no matching browser activity|no browser/i,
    text: `This needs a web browser, and none is turned on on this ${DEVICE}. Turn on Chrome (Settings → Apps → Chrome → Turn on) or install a browser, then try again.`,
  },
  { test: /ActivityNotFoundException|no activity found to handle|could not open url/i, text: `No app on this ${DEVICE} can open this.` },
  {
    test: /network request failed|failed to fetch|fetch failed|networkerror|network error|internet connection appears to be offline|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|aborterror|aborted a request|fetcherror|request timeout/i,
    text: "Couldn't reach Wayfare. Check your internet connection and try again.",
  },
  { test: /too many requests|rate limit|429/i, text: 'Too many tries in a short time. Wait a minute, then try again.' },
  { test: /invalid login credentials/i, text: "That email and password don't match. Try again, or reset your password." },
  { test: /email not confirmed/i, text: 'Confirm your email first. Check your inbox for the link.' },
  { test: /user already registered|already been registered/i, text: 'That email already has an account. Sign in instead.' },
  { test: /jwt expired|invalid jwt|refresh token|session (has )?expired|not authenticated|auth session missing/i, text: 'You were signed out. Sign in again and retry.' },
  { test: /no space left|disk full|SQLITE_FULL|storage is full/i, text: 'Your phone is out of storage. Free up some space and try again.' },
  { test: /permission (was )?denied|not granted|E_MISSING_PERMISSION/i, text: 'Wayfare needs permission for this. Allow it in your phone settings, then try again.' },
];

/** Wording that only a developer should see. */
const TECHNICAL =
  /call to function|caused by|exception|typeerror|referenceerror|syntaxerror|undefined|null is not|is not a function|cannot read propert|unexpected token|json|sqlite|PGRST|violates|duplicate key|row-level security|relation ".*"|column ".*"|status code|http\s?\d{3}|\bE_[A-Z_]+|expo[A-Z]\w+|native module|\bat \w+ \(|\[object /i;

/** The text to show for a failure; `fallback` says, in plain words, what didn't work. */
export function userMessage(e: unknown, fallback: string): string {
  const raw = typeof e === 'string' ? e : e instanceof Error ? e.message : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message ?? '') : '';
  const msg = raw.trim();
  if (!msg) return fallback;
  for (const k of KNOWN) if (k.test.test(msg)) return k.text;
  if (TECHNICAL.test(msg) || msg.length > 180) return fallback;
  return msg;
}
