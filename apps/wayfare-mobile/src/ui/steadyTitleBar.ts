import { Platform } from 'react-native';

/**
 * A page's title bar doesn't change because the page holds something unsaved.
 *
 * While "Discard changes?" is on guard (useDiscardGuard), the page stack switches off a menu in the title bar that only
 * iPhones have, and on again when the guard goes. On Android that is a change of the title bar all the same. React Native
 * merges it with whatever happens in the same moment, takes pages away first and changes title bars after, and a title
 * bar that is changed when its page has just gone ends everything inside the app: a blank screen until it is closed and
 * opened again. So: "Cancel" on the cover page after a tap, a moment deleted after a change, a journey deleted with a
 * half-written moment on it. Without that menu from the start there is nothing to change.
 */
export const steadyTitleBar = Platform.OS === 'android' ? { headerBackButtonMenuEnabled: false } : {};
