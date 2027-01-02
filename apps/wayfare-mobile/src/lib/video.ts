import * as VideoThumbnails from 'expo-video-thumbnails';
import { persistFile } from './upload';
import { videoThumbUri } from './media';
import { atMost } from './atMost';
export * from './videoRules';

/** How long saving waits for a clip's still frame. A phone that takes longer makes it while the moment is already saved. */
const STILL_WAIT_MS = 8_000;

/**
 * Copies a clip into the app's own storage (on this phone only: videos are never uploaded) and
 * saves a still frame beside it for the moment's tile.
 */
export async function persistVideo(uri: string, mediaId: string) {
  const ext = /\.(mov|m4v|webm|3gp)$/i.exec(uri)?.[1]?.toLowerCase() ?? 'mp4';
  const stored = await persistFile(uri, 'video', `${mediaId}.${ext}`);
  // Without a still frame, or until it is there, the tile shows a plain play badge.
  const still = VideoThumbnails.getThumbnailAsync(stored, { time: 500, quality: 0.7 }).then(({ uri: frame }) => persistFile(frame, 'video', `${mediaId}.thumb.jpg`));
  await atMost(STILL_WAIT_MS, still);
  const mimeType = ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : ext === '3gp' ? 'video/3gpp' : 'video/mp4';
  return { uri: stored, mimeType, thumb: videoThumbUri(stored) };
}
