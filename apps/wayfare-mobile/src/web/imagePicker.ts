/**
 * Camera and photo library in a browser: takes the place of expo-image-picker there (metro.config.js). The browser's own
 * file chooser opens; on an iPhone that is the photo library, or the camera. What was picked is copied into Wayfare's own
 * store at once, so a moment being written still has its photos when the iPhone has closed the page in between. Photos for a
 * moment (`readyAs`) are handed over right away and copied in the background, smaller (readyPhotos.ts).
 */
import { EXIF_READ_BYTES, readJpegExif } from '../lib/jpegExif';
import { uuid } from '../lib/id';
import { everyBrowserOpens, readyName } from '../lib/readyPhoto';
import { videoProblem } from '../lib/videoRules';
import { cacheDirectory, documentDirectory, writeFile } from './fileSystem';
import { CannotOpen, measurePicture, measureVideo } from './pictures';
import { makeReady } from './readyPhotos';

type Options = {
  mediaTypes?: string[] | string;
  allowsMultipleSelection?: boolean;
  selectionLimit?: number;
  cameraType?: string;
  exif?: boolean;
  /** Something was picked; copying it takes a moment from here. Not called when the chooser is closed without a photo. */
  onChosen?: () => void;
  /**
   * The chooser is open, or the phone is still handing over what was chosen in it: a page can't tell the two apart. With many
   * photos an iPhone needs a while for that, after its chooser is gone.
   */
  onWaiting?: (waiting: boolean) => void;
  /** Photos are only wanted in this size: they come at once and are made smaller in the background. */
  readyAs?: { edge: number; quality: number };
};

export const CameraType = { front: 'front', back: 'back' } as const;
export const UIImagePickerControllerQualityType = { High: 0, Medium: 1, Low: 2 } as const;

const allowed = { status: 'granted', granted: true, canAskAgain: true, expires: 'never' } as const;
/** The browser asks by itself, when the camera opens. */
export const requestCameraPermissionsAsync = async () => allowed;
export const requestMediaLibraryPermissionsAsync = async () => allowed;
/** Nothing is ever left behind: a page that was closed has forgotten its chooser. */
export const getPendingResultAsync = async () => null;

function choose(accept: string, options: { multiple?: boolean; capture?: 'user' | 'environment'; onWaiting?: (waiting: boolean) => void }): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = Boolean(options.multiple);
    if (options.capture) input.setAttribute('capture', options.capture);
    input.style.display = 'none';
    // In the page: Safari sometimes forgets an input that nothing holds on to, and the choice never arrives.
    document.body.appendChild(input);
    // Whoever touches the page has left the chooser: older iPhones don't say when it was closed without a photo.
    const touched = () => options.onWaiting?.(false);
    const finish = (files: File[]) => {
      input.remove();
      document.removeEventListener('pointerdown', touched, true);
      options.onWaiting?.(false);
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    input.click();
    if (!options.onWaiting) return;
    options.onWaiting(true);
    document.addEventListener('pointerdown', touched, { capture: true, once: true });
  });
}

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic', 'image/gif': 'gif', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/3gpp': '3gp' };

/** For a moment: here at once, made smaller later (`start`). */
async function toComingAsset(file: File, size: { edge: number; quality: number }) {
  const start = new Uint8Array(await file.slice(0, EXIF_READ_BYTES).arrayBuffer());
  // Others may not open here (HEIC): that is said now, not at Save.
  if (!everyBrowserOpens(start)) await measurePicture(file);
  // Among the journal's photos from the start, so Save has nothing to copy. One that is never saved goes with the clean-up at
  // the next launch (mediaTidy.ts).
  const uri = `${documentDirectory}journal/${readyName(uuid())}`;
  return {
    asset: { uri, assetId: null, fileName: file.name, fileSize: file.size, mimeType: 'image/jpeg', type: 'image' as const, width: 0, height: 0, duration: null, exif: readJpegExif(start) },
    start: () => makeReady(uri, file, size),
  };
}

async function toAsset(file: File) {
  const video = file.type.startsWith('video/');
  const extension = EXTENSIONS[file.type] ?? /\.([a-z0-9]{2,4})$/i.exec(file.name)?.[1]?.toLowerCase() ?? (video ? 'mp4' : 'jpg');
  const uri = `${cacheDirectory}ImagePicker/${uuid()}.${extension}`;
  const base = { uri, assetId: null, fileName: file.name, fileSize: file.size, mimeType: file.type || undefined };
  if (video) {
    const { width, height, seconds } = await measureVideo(file);
    const duration = seconds == null ? null : Math.round(seconds * 1000);
    // One that will be refused anyway (goodClips) isn't copied first: an iPhone's holiday film can be some gigabytes.
    const refused = Boolean(videoProblem({ durationMs: duration, fileSize: file.size }));
    if (!refused) await writeFile(uri, file);
    return { ...base, uri: refused ? '' : uri, type: 'video' as const, width, height, duration, exif: null };
  }
  await writeFile(uri, file);
  const exif = readJpegExif(new Uint8Array(await file.slice(0, EXIF_READ_BYTES).arrayBuffer()));
  const { width, height } = await measurePicture(file);
  return { ...base, type: 'image' as const, width, height, duration: null, exif };
}

async function pick(files: File[], limit?: number, { onChosen, readyAs }: Options = {}) {
  const chosen = limit ? files.slice(0, limit) : files;
  if (!chosen.length) return { canceled: true as const, assets: null };
  onChosen?.();
  const assets = [];
  const later: (() => void)[] = [];
  let unopened = 0;
  // One after the other: ten large photos at once are too much for an older iPhone's memory.
  for (const file of chosen) {
    try {
      if (readyAs && !file.type.startsWith('video/')) {
        const { asset, start } = await toComingAsset(file, readyAs);
        assets.push(asset);
        later.push(start);
      } else assets.push(await toAsset(file));
    } catch (error) {
      // One photo this browser can't open doesn't take the others with it.
      if (chosen.length === 1 || !(error instanceof CannotOpen)) throw error;
      unopened += 1;
    }
  }
  if (!assets.length) throw new CannotOpen();
  for (const start of later) start();
  // The browser's chooser knows no limit: the caller says how many stayed behind.
  return { canceled: false as const, assets, leftBehind: files.length - chosen.length, unopened };
}

const wants = (options: Options, kind: 'images' | 'videos') => (options.mediaTypes ?? ['images']).includes(kind);

export async function launchImageLibraryAsync(options: Options = {}) {
  const accept = [wants(options, 'images') ? 'image/*' : '', wants(options, 'videos') ? 'video/*' : ''].filter(Boolean).join(',');
  return pick(await choose(accept, { multiple: options.allowsMultipleSelection, onWaiting: options.onWaiting }), options.allowsMultipleSelection ? options.selectionLimit : 1, options);
}

export async function launchCameraAsync(options: Options = {}) {
  const accept = wants(options, 'videos') && !wants(options, 'images') ? 'video/*' : 'image/*';
  return pick(await choose(accept, { capture: options.cameraType === 'front' ? 'user' : 'environment', onWaiting: options.onWaiting }), 1, options);
}
