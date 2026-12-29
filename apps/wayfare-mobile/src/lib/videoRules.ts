// Plain rules for video clips (no native code here, so they're unit-tested).

/** Clips are short moments, not films: these keep the phone's storage in check. */
export const MAX_VIDEO_SECONDS = 60;
export const MAX_VIDEO_MB = 150;
export const MAX_VIDEOS_PER_MOMENT = 3;

export type PickedVideo = { uri: string; durationMs?: number | null; fileSize?: number | null; mimeType?: string | null; width?: number; height?: number };

/** Why a picked clip can't be added, in plain words (null when it's fine). */
export function videoProblem(v: Pick<PickedVideo, 'durationMs' | 'fileSize'>): string | null {
  if (v.durationMs != null && v.durationMs > (MAX_VIDEO_SECONDS + 1) * 1000) return `Clips can be up to ${MAX_VIDEO_SECONDS} seconds. Trim it in your gallery and add it again.`;
  if (v.fileSize != null && v.fileSize > MAX_VIDEO_MB * 1024 * 1024) return `That clip is over ${MAX_VIDEO_MB} MB. Try a shorter one.`;
  return null;
}

/** A video clip's file on this phone (clips are always stored with their video extension). */
export function isVideoUri(uri: string | null | undefined) {
  return /\.(mp4|mov|m4v|webm|3gp)$/i.test(uri ?? '');
}
