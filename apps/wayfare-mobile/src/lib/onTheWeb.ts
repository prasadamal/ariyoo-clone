import { Platform } from 'react-native';
import { DEVICE } from './device';

/** Wayfare in a browser, or on the Home Screen from there (ariyoo.app/wayfare/app). */
export const ON_WEB = Platform.OS === 'web';
export const ON_WEB_PHONE = ON_WEB && DEVICE === 'phone';
export const ON_COMPUTER = ON_WEB && DEVICE === 'computer';

/** What no website can do on any phone. Said before the start, where the phone app would go on by itself. */
export const ONLY_WHILE_OPEN = {
  route: 'Keep Wayfare open while you record: a website gets no location once you leave it or lock the phone. The screen stays on by itself.',
  live: 'Your link is updated only while Wayfare is open on the screen. A website gets no location in the background.',
  checkIn: 'Keep Wayfare open for this: a website can’t ring once it is closed. For a long wait, set an alarm on your phone too.',
} as const;

/** A computer stands on a desk and only guesses where it is. */
export const USE_YOUR_PHONE = {
  route: 'Record your route on your phone: open ariyoo.app/wayfare/app there and sign in. With cloud backup on, it shows up here too.',
  live: 'Share your live location from the phone you carry: open ariyoo.app/wayfare/app there and sign in.',
} as const;
