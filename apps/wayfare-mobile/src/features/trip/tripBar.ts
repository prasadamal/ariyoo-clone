/** The bar's height, without the phone's own status bar above it. */
export const TRIP_BAR = 52;

/** What the top of the journey page shows: only the cover, also the arrow, or the arrow and the journey's name. */
export type TripBar = 'cover' | 'arrow' | 'name';

/**
 * How far down the cover its round arrow and the end of the journey's name are, seen from the top of the page. The bar
 * comes just as the arrow leaves, and takes the name over just as the name goes under the bar: there is always one arrow
 * in sight and never two names.
 */
export function tripBarAt(scrollY: number, arrowEnd: number, nameEnd: number): TripBar {
  if (scrollY <= arrowEnd) return 'cover';
  return scrollY > Math.max(arrowEnd, nameEnd - TRIP_BAR) ? 'name' : 'arrow';
}
