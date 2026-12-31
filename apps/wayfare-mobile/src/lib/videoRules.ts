// Plain rules for video clips (no native code here, so they're unit-tested).

/** Clips are short moments, not films: these keep the phone's storage in check. */
export const MAX_VIDEO_SECONDS = 60;
export const MAX_VIDEO_MB = 150;
export const MAX_VIDEOS_PER_MOMENT = 3;

/** Left free on the phone, whatever is saved: one without any room stops working. */
export const KEEP_FREE_MB = 200;

export type PickedVideo = { uri: string; durationMs?: number | null; fileSize?: number | null; mimeType?: string | null; width?: number; height?: number };

/** Why a picked clip can't be added, in plain words (null when it's fine). */
export function videoProblem(v: Pick<PickedVideo, 'durationMs' | 'fileSize'>): string | null {
  if (v.durationMs != null && v.durationMs > (MAX_VIDEO_SECONDS + 1) * 1000) return `Clips can be up to ${MAX_VIDEO_SECONDS} seconds. Trim it in your gallery and add it again.`;
  if (v.fileSize != null && v.fileSize > MAX_VIDEO_MB * 1024 * 1024) return `That clip is over ${MAX_VIDEO_MB} MB. Keep it shorter, or record in Full HD instead of 4K.`;
  return null;
}

/** Why a clip that is short and small enough can't be kept now: there is no room for it. `freeBytes` null: the phone doesn't say. */
export function roomProblem(fileSize: number | null | undefined, freeBytes: number | null): string | null {
  if (freeBytes == null || freeBytes >= (fileSize ?? 0) + KEEP_FREE_MB * 1024 * 1024) return null;
  return 'There isn\u2019t enough room left for that clip. Free some space, then add it again.';
}

/** A video clip's file on this phone (clips are always stored with their video extension). */
export function isVideoUri(uri: string | null | undefined) {
  return /\.(mp4|mov|m4v|webm|3gp)$/i.test(uri ?? '');
}
