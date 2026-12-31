/** The height of the bar with the arrow at the top of the journey page, without the phone's own status bar above it. */
export const TRIP_BAR = 48;

/** The room between that bar and the cover: small, so the arrow stands close to the photo. */
export const COVER_GAP = 4;

/**
 * Whether the bar shows the journey's name: once the name on the cover has gone under the bar, so it is never there
 * twice. nameEnd is where the name ends, seen from the top of the cover; 0 until the cover is measured.
 */
export function nameInBar(scrollY: number, nameEnd: number): boolean {
  return nameEnd > 0 && scrollY > COVER_GAP + nameEnd;
}
