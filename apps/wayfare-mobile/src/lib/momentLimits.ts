import { MAX_PHOTOS_PER_MOMENT } from './shareInRules';
import { MAX_VIDEOS_PER_MOMENT } from './videoRules';

/**
 * How much one moment holds, wherever its photos come from (the box, a saved moment, another app): 10 photos and clips
 * together, at most 3 of them clips. Pure: unit-tested.
 */
type Already = { photos: number; clips: number };

export const roomInMoment = (has: Already) => Math.max(0, MAX_PHOTOS_PER_MOMENT - has.photos - has.clips);

/** What of it fits, in the order picked, and in plain words what stays out (null: all of it fits). */
export function fitsInMoment<T>(picked: readonly T[], isClip: (p: T) => boolean, has: Already): { taken: T[]; said: string | null } {
  let room = roomInMoment(has);
  let clips = MAX_VIDEOS_PER_MOMENT - has.clips;
  let clipsOut = 0;
  const taken: T[] = [];
  for (const p of picked) {
    if (isClip(p) && clips <= 0) clipsOut += 1;
    else if (room > 0) {
      room -= 1;
      if (isClip(p)) clips -= 1;
      taken.push(p);
    }
  }
  const left = picked.length - taken.length;
  if (!left) return { taken, said: null };
  // Only clips stay out, and only for being a fourth one.
  if (left === clipsOut) return { taken, said: `A moment holds up to ${MAX_VIDEOS_PER_MOMENT} video clips.` };
  return { taken, said: `Added ${taken.length} of ${picked.length}: a moment holds up to ${MAX_PHOTOS_PER_MOMENT} photos. Put the others in a new one.` };
}

export const MOMENT_FULL = `This moment is full: it holds up to ${MAX_PHOTOS_PER_MOMENT} photos. Put more in a new one.`;

/** What the box or the sorting page holds so far. */
export const howFull = (photos: readonly { video?: unknown }[]): Already => {
  const clips = photos.filter(p => p.video).length;
  return { photos: photos.length - clips, clips };
};
/** What a saved moment holds: its voice notes don't count. */
export const howFullSaved = (files: readonly { mime_type: string | null }[]): Already => ({
  photos: files.filter(f => !/^(audio|video)/.test(f.mime_type ?? '')).length,
  clips: files.filter(f => /^video/.test(f.mime_type ?? '')).length,
});
