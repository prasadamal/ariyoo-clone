import { useWindowDimensions } from 'react-native';
import { ON_WEB } from './onTheWeb';

/** From this window width on, Wayfare in a browser is a column in the middle, this wide (public/index.html). */
const WIDE_WINDOW = 600;
const COLUMN = 480;

/** How wide Wayfare's page is in a window: on a phone the whole window, in a browser on a wide screen its column. */
export const pageWidthIn = (window: number, web = ON_WEB) => (web && window >= WIDE_WINDOW ? COLUMN : window);

/** useWindowDimensions for a page: with the width that Wayfare really has. */
export function usePageDimensions() {
  const window = useWindowDimensions();
  return { ...window, width: pageWidthIn(window.width) };
}
