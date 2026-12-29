/** A clip's still frame in a browser: takes the place of expo-video-thumbnails there (metro.config.js). */
import { uuid } from '../lib/id';
import { cacheDirectory, readFile, writeFile } from './fileSystem';
import { videoFrame } from './pictures';

export async function getThumbnailAsync(uri: string, options: { time?: number; quality?: number } = {}) {
  const frame = await videoFrame(await readFile(uri), (options.time ?? 0) / 1000, options.quality ?? 0.8);
  if (!frame) throw new Error('No still frame');
  const saved = `${cacheDirectory}ImageManipulator/${uuid()}.jpg`;
  await writeFile(saved, frame.blob);
  return { uri: saved, width: frame.width, height: frame.height };
}
