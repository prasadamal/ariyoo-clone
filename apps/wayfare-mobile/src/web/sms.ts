/** Opens the phone's messages with the text filled in, from a browser: in place of expo-sms (metro.config.js). */
import { showDialog } from './dialog';
import { messageLink } from './messageLink';

export const isAvailableAsync = async () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/.test(navigator.userAgent);

export async function sendSMSAsync(phones: string | string[], message: string): Promise<{ result: 'unknown' }> {
  // Browsers leave for another app only shortly after a tap. Finding the place for an SOS can take longer: tap once more.
  if (navigator.userActivation && !navigator.userActivation.isActive) {
    const which = await showDialog('Your message is ready', undefined, [{ text: 'Not now', style: 'cancel' }, { text: 'Open it' }], false);
    if (which !== 1) return { result: 'unknown' };
  }
  window.location.href = messageLink([phones].flat(), message, /iPhone|iPad|iPod/.test(navigator.userAgent));
  return { result: 'unknown' };
}
