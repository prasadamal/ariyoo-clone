/**
 * The size at which a heading's longest word still fits on a line of `width`. A longer one was broken in the middle
 * ("Annapoornes-hwari") or cut off. `letter`: how wide a letter of the heavy Inter is, at size 1.
 */
export function sizeForWords(text: string, size: number, width: number, { fontScale = 1, least = 16, letter = 0.62 } = {}) {
  const longest = Math.max(1, ...text.split(/\s+/).map(word => [...word].length));
  return Math.max(least, Math.min(size, Math.floor(width / (longest * letter * fontScale))));
}
