import { Alert, Linking } from 'react-native';
import { SUPPORT_EMAIL } from '../config';
import { DEVICE } from './device';

/**
 * Opens a link in another app (browser, email, phone, messages, maps). On a phone with no app for
 * it (no browser turned on, no email app, a tablet without calling) Linking rejects; without this the
 * tap silently did nothing, or showed the raw native error. Here the person is told why, in words.
 */
export function linkProblem(url: string): string {
  const lower = url.toLowerCase();
  if (lower.startsWith('mailto:')) {
    const to = decodeURIComponent(url.slice(7).split('?')[0] || SUPPORT_EMAIL);
    return `No email app is set up on this ${DEVICE}. Write to ${to} from any email account.`;
  }
  if (lower.startsWith('tel:')) return `This phone can't make calls. Call ${decodeURIComponent(url.slice(4))} from another phone.`;
  if (lower.startsWith('sms:')) return `No messaging app is set up on this ${DEVICE}, so the message could not be opened.`;
  if (lower.startsWith('http')) return `This needs a web browser, and none is turned on on this ${DEVICE}. Turn on Chrome (Settings → Apps → Chrome → Turn on) or install a browser, then try again.`;
  return `No app on this ${DEVICE} can open this.`;
}

/** Opens `url`; if no app can, says why. Resolves true when it opened. Never throws. */
export async function openLink(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    Alert.alert("Couldn't open this", linkProblem(url));
    return false;
  }
}
