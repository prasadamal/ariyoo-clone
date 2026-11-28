import { Platform } from 'react-native';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { persistFile } from './upload';
import { videoThumbUri } from './media';
export * from './videoRules';

/**
 * Copies a clip into the app's own storage (on this phone only: videos are never uploaded) and
 * saves a still frame beside it for the moment's tile.
 */
export async function persistVideo(uri: string, mediaId: string) {
  const ext = /\.(mov|m4v|webm|3gp)$/i.exec(uri)?.[1]?.toLowerCase() ?? 'mp4';
  const stored = await persistFile(uri, 'video', `${mediaId}.${ext}`);
  if (Platform.OS !== 'web') {
    try {
      const { uri: frame } = await VideoThumbnails.getThumbnailAsync(stored, { time: 500, quality: 0.7 });
      await persistFile(frame, 'video', `${mediaId}.thumb.jpg`);
    } catch {
      // No still frame: the tile shows a plain play badge instead.
    }
  }
  const mimeType = ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : ext === '3gp' ? 'video/3gpp' : 'video/mp4';
  return { uri: stored, mimeType, thumb: videoThumbUri(stored) };
}
