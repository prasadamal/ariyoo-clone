import { isSupabaseConfigured } from '../config';
import { uuid } from './id';
import { readyFile } from './readyFile';
import { isReadyPhoto, JOURNAL_PHOTO } from './readyPhoto';
import { keptUrl, persistFile, prepareImage, signedUrl, uploadFile } from './upload';
import { isVideoUri } from './videoRules';

export const ENTRY_MEDIA_BUCKET = 'entry-media';

export function buildStoragePath(userId: string, tripId: string, mediaId: string, ext: string) {
  return `${userId}/${tripId}/${mediaId}.${ext}`;
}

export function guessExt(uri: string, mimeType?: string | null) {
  if (mimeType?.includes('wav')) return 'wav'; // voice notes written out by speech recognition
  if (mimeType?.includes('audio') || mimeType?.includes('m4a')) return 'm4a';
  if (mimeType?.includes('png')) return 'png';
  if (mimeType?.includes('webp')) return 'webp';
  if (mimeType?.includes('heic')) return 'heic';
  if (uri.toLowerCase().endsWith('.png')) return 'png';
  return 'jpg';
}

export function isAudio(mimeType: string | null | undefined) {
  return (mimeType ?? '').startsWith('audio');
}

/** Video clips stay on this phone only (never uploaded; see video.ts). */
export function isVideo(mimeType: string | null | undefined) {
  return (mimeType ?? '').startsWith('video');
}

/** A still photo (not a voice note or a video clip). */
export function isPhoto(mimeType: string | null | undefined) {
  return !isAudio(mimeType) && !isVideo(mimeType);
}

export { isVideoUri };

/** What to draw for a tile: the photo itself, or a clip's still frame. */
export function stillFor(uri: string) {
  return isVideoUri(uri) ? videoThumbUri(uri) : uri;
}

/** The still frame saved next to a video clip ("…/abc.mp4" → "…/abc.thumb.jpg"). */
export function videoThumbUri(localUri: string) {
  return localUri.replace(/\.[a-z0-9]+$/i, '') + '.thumb.jpg';
}

/** Compresses a picked photo and stores it durably for the journal. */
export async function persistJournalPhoto(uri: string, mediaId: string, size?: { width?: number; height?: number }) {
  // Picked in a browser, it is in its place already, in this size (src/web/readyPhotos.ts).
  if (isReadyPhoto(uri)) return { uri: await readyFile(uri), mimeType: 'image/jpeg' as const };
  const prepared = await prepareImage(uri, JOURNAL_PHOTO.edge, JOURNAL_PHOTO.quality, size);
  return { uri: await persistFile(prepared.uri, 'journal', `${mediaId}.jpg`), mimeType: prepared.mimeType };
}

/** A journey's cover photo, resized and kept in the app's own storage (on this phone only). */
export async function persistCoverPhoto(uri: string, size?: { width?: number; height?: number }) {
  // Large enough to be cropped (PhotoCrop) and still be sharp.
  const prepared = await prepareImage(uri, 2048, 0.78, size);
  return persistFile(prepared.uri, 'covers', `${uuid()}.jpg`);
}

/** Moves a voice recording out of the cache directory. */
export async function persistVoiceNote(uri: string, mediaId: string) {
  return persistFile(uri, 'voice', `${mediaId}.m4a`);
}

/** Uploads a journal photo or voice note; returns its storage path. */
export async function uploadEntryMedia(params: {
  userId: string;
  tripId: string;
  mediaId: string;
  localUri: string;
  mimeType?: string | null;
}): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
  const ext = guessExt(params.localUri, params.mimeType);
  const path = buildStoragePath(params.userId, params.tripId, params.mediaId, ext);
  const contentType =
    params.mimeType ??
    (ext === 'm4a' ? 'audio/m4a' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
  return uploadFile({ bucket: ENTRY_MEDIA_BUCKET, path, localUri: params.localUri, contentType });
}

/** Playable / viewable URI: the local file when present, else a signed cloud URL. */
export async function resolveMediaUri(media: { local_uri: string; storage_path: string | null }) {
  if (media.local_uri) return media.local_uri;
  if (media.storage_path) return signedUrl(ENTRY_MEDIA_BUCKET, media.storage_path);
  return null;
}

/** The same for a photo's tile, which always has an address: without signal, the one that opens a photo seen before. */
export const pictureUri = async (media: { local_uri: string; storage_path: string | null }): Promise<string> =>
  (await resolveMediaUri(media).catch(() => null)) ?? (media.storage_path ? keptUrl(ENTRY_MEDIA_BUCKET, media.storage_path) : null) ?? '';
