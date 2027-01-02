// Plain rules for video clips (no native code here, so they're unit-tested).

/** Clips are short moments, not films: these keep the phone's storage in check. */
export const MAX_VIDEO_SECONDS = 60;
export const MAX_VIDEO_MB = 150;
export const MAX_VIDEOS_PER_MOMENT = 3;
/** Where the phone makes a saved clip smaller by itself (clipShrink.ts), a minute in 4K is welcome too. */
export const MAX_VIDEO_MB_SHRUNK = 500;

/** Left free on the phone, whatever is saved: one without any room stops working. */
export const KEEP_FREE_MB = 200;

export type PickedVideo = { uri: string; durationMs?: number | null; fileSize?: number | null; mimeType?: string | null; width?: number; height?: number };

/** Why a picked clip can't be added, in plain words (null when it's fine). */
export function videoProblem(v: Pick<PickedVideo, 'durationMs' | 'fileSize'>, maxMb = MAX_VIDEO_MB): string | null {
  if (v.durationMs != null && v.durationMs > (MAX_VIDEO_SECONDS + 1) * 1000) return `Clips can be up to ${MAX_VIDEO_SECONDS} seconds. Trim it in your gallery and add it again.`;
  if (v.fileSize != null && v.fileSize > maxMb * 1024 * 1024) return `That clip is over ${maxMb} MB. Keep it shorter, or record in Full HD instead of 4K.`;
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

/** A clip's sides as it is shown, its length, and its bits a second (0: the phone doesn't say). */
export type ClipLook = { width: number; height: number; durationMs: number; bitrate: number };

/**
 * How to make a clip smaller: at most Full HD, with the bits that takes on a phone's screen (phones record with three times as
 * many). `shortSide` 0: its sides stay. Null: it is small enough already, or not a clip this can judge.
 */
export function shrinkPlan(look: ClipLook, fileSize: number): { shortSide: number; bitrate: number } | null {
  const side = Math.min(look.width, look.height);
  if (!(side > 0) || !(look.durationMs > 0)) return null;
  const bitrate = side > 720 ? 6_000_000 : 3_500_000;
  const shortSide = side > 1080 ? 1080 : 0;
  const now = look.bitrate || (fileSize * 8000) / look.durationMs;
  return shortSide || now >= bitrate * 1.5 ? { shortSide, bitrate } : null;
}

/** A copy that saves less than a fifth isn't worth the quality it costs. */
export const worthKeeping = (before: number, after: number) => after > 0 && after < before * 0.8;

/** Whether the smaller copy is the whole clip: as long, and standing or lying like it. */
export const sameClip = (was: ClipLook, is: ClipLook) =>
  Math.abs(was.durationMs - is.durationMs) <= 1000 && is.width > 0 && is.height > 0 && was.width > was.height === is.width > is.height;
