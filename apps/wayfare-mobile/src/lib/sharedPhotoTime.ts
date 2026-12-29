import * as FileSystem from 'expo-file-system/legacy';
import { base64ToBytes, EXIF_READ_BYTES, readJpegExif } from './jpegExif';
import { earliestTakenAt, exifTakenAt } from './photoTime';
import { videoRecordedAt } from './videoTime';

/** When a photo file was taken (from its EXIF), or null. Reads only the start of the file. Never throws. */
export async function photoFileTakenAt(path: string): Promise<string | null> {
  try {
    const uri = path.startsWith('/') ? `file://${path}` : path;
    const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: EXIF_READ_BYTES });
    return exifTakenAt(readJpegExif(base64ToBytes(b64)));
  } catch {
    return null;
  }
}

/** When a video clip was recorded (written into it by the phone), or null. Reads a few lines of the file. Never throws. */
export async function videoFileTakenAt(path: string): Promise<string | null> {
  const uri = path.startsWith('/') ? `file://${path}` : path;
  const info = await FileSystem.getInfoAsync(uri).catch(() => null);
  if (!info?.exists || info.isDirectory) return null;
  return videoRecordedAt(
    async (position, length) => base64ToBytes(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position, length })),
    info.size
  );
}

/** The earliest time any of the shared photos and clips was taken (null when none say). */
export async function sharedPhotosTakenAt(files: { path: string; mimeType?: string | null }[]): Promise<string | null> {
  const times: (string | null)[] = [];
  for (const f of files.slice(0, 10)) {
    times.push(await (f.mimeType?.startsWith('video') ? videoFileTakenAt(f.path) : photoFileTakenAt(f.path)));
  }
  return earliestTakenAt(times);
}
