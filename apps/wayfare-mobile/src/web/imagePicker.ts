/**
 * Camera and photo library in a browser: takes the place of expo-image-picker there (metro.config.js). The browser's own
 * file chooser opens; on an iPhone that is the photo library, or the camera. What was picked is copied into Wayfare's own
 * store at once, so a moment being written still has its photos when the iPhone has closed the page in between.
 */
import { EXIF_READ_BYTES, readJpegExif } from '../lib/jpegExif';
import { uuid } from '../lib/id';
import { cacheDirectory, writeFile } from './fileSystem';
import { measurePicture, measureVideo } from './pictures';

type Options = {
  mediaTypes?: string[] | string;
  allowsMultipleSelection?: boolean;
  selectionLimit?: number;
  cameraType?: string;
  exif?: boolean;
  /** Something was picked; copying it takes a moment from here. Not called when the chooser is closed without a photo. */
  onChosen?: () => void;
};

export const CameraType = { front: 'front', back: 'back' } as const;
export const UIImagePickerControllerQualityType = { High: 0, Medium: 1, Low: 2 } as const;

const allowed = { status: 'granted', granted: true, canAskAgain: true, expires: 'never' } as const;
/** The browser asks by itself, when the camera opens. */
export const requestCameraPermissionsAsync = async () => allowed;
export const requestMediaLibraryPermissionsAsync = async () => allowed;
/** Nothing is ever left behind: a page that was closed has forgotten its chooser. */
export const getPendingResultAsync = async () => null;

function choose(accept: string, options: { multiple?: boolean; capture?: 'user' | 'environment' }): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = Boolean(options.multiple);
    if (options.capture) input.setAttribute('capture', options.capture);
    input.style.display = 'none';
    // In the page: Safari sometimes forgets an input that nothing holds on to, and the choice never arrives.
    document.body.appendChild(input);
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    input.click();
  });
}

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic', 'image/gif': 'gif', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/3gpp': '3gp' };

async function toAsset(file: File) {
  const video = file.type.startsWith('video/');
  const extension = EXTENSIONS[file.type] ?? /\.([a-z0-9]{2,4})$/i.exec(file.name)?.[1]?.toLowerCase() ?? (video ? 'mp4' : 'jpg');
  const uri = `${cacheDirectory}ImagePicker/${uuid()}.${extension}`;
  await writeFile(uri, file);
  const base = { uri, assetId: null, fileName: file.name, fileSize: file.size, mimeType: file.type || undefined };
  if (video) {
    const { width, height, seconds } = await measureVideo(file);
    return { ...base, type: 'video' as const, width, height, duration: seconds == null ? null : Math.round(seconds * 1000), exif: null };
  }
  const exif = readJpegExif(new Uint8Array(await file.slice(0, EXIF_READ_BYTES).arrayBuffer()));
  const { width, height } = await measurePicture(file);
  return { ...base, type: 'image' as const, width, height, duration: null, exif };
}

async function pick(files: File[], limit?: number, onChosen?: () => void) {
  const chosen = limit ? files.slice(0, limit) : files;
  if (!chosen.length) return { canceled: true as const, assets: null };
  onChosen?.();
  const assets = [];
  // One after the other: ten large photos at once are too much for an older iPhone's memory.
  for (const file of chosen) assets.push(await toAsset(file));
  // The browser's chooser knows no limit: the caller says how many stayed behind.
  return { canceled: false as const, assets, leftBehind: files.length - chosen.length };
}

const wants = (options: Options, kind: 'images' | 'videos') => (options.mediaTypes ?? ['images']).includes(kind);

export async function launchImageLibraryAsync(options: Options = {}) {
  const accept = [wants(options, 'images') ? 'image/*' : '', wants(options, 'videos') ? 'video/*' : ''].filter(Boolean).join(',');
  return pick(await choose(accept, { multiple: options.allowsMultipleSelection }), options.allowsMultipleSelection ? options.selectionLimit : 1, options.onChosen);
}

export async function launchCameraAsync(options: Options = {}) {
  const accept = wants(options, 'videos') && !wants(options, 'images') ? 'video/*' : 'image/*';
  return pick(await choose(accept, { capture: options.cameraType === 'front' ? 'user' : 'environment' }), 1);
}
