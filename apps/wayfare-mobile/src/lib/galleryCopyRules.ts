/** The camera photos (not clips, not gallery picks) that should be copied to the gallery. */
export function photosToCopy<T extends { uri: string; fromCamera?: boolean; video?: unknown }>(photos: T[]): T[] {
  return photos.filter(p => p.fromCamera && !p.video && p.uri);
}

/** Stored value → switch state: on unless it was switched off. */
export const galleryCopyOn = (stored: string | null): boolean => stored !== 'off';
