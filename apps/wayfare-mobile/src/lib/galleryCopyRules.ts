/** What was taken with Wayfare's camera, photos and clips (not gallery picks), to be copied to the gallery. A clip isn't
 *  backed up, so that copy is the only second one. */
export function photosToCopy<T extends { uri: string; fromCamera?: boolean }>(photos: T[]): T[] {
  return photos.filter(p => p.fromCamera && p.uri);
}

/** Stored value → switch state: on unless it was switched off. */
export const galleryCopyOn = (stored: string | null): boolean => stored !== 'off';
