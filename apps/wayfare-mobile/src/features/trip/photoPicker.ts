import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Platform } from 'react-native';
import { holdLock } from '../../lib/lockHold';
import { dropPickedCopies } from '../../lib/localFiles';
import { cameraPhotoLeft, type LeftFile } from '../../lib/momentDraft';
import { exifTakenAt } from '../../lib/photoTime';
import { copyFilesToGallery } from '../../lib/saveToGallery';
import { videoFileTakenAt } from '../../lib/sharedPhotoTime';
import { VIDEO_ENABLED } from '../../lib/features';
import { MAX_PHOTOS_PER_MOMENT } from '../../lib/shareInRules';
import { isVideoUri, MAX_VIDEO_SECONDS, roomProblem, videoProblem } from '../../lib/videoRules';
import { BROWSER_ASKS_FOR_PHOTOS, DEVICE } from '../../lib/device';
import { JOURNAL_PHOTO } from '../../lib/readyPhoto';

/**
 * takenAt: when the photo or clip was taken (from the file itself), when it says. video: set for a
 * video clip (kept on this phone only).
 */
export type PickedPhoto = {
  uri: string;
  width?: number;
  height?: number;
  takenAt?: string | null;
  /** Taken or recorded with Wayfare's camera just now (so not in the gallery yet). */
  fromCamera?: boolean;
  video?: { durationMs: number | null; fileSize: number | null; mimeType: string | null };
};

export type PhotoSource = 'camera' | 'library';

/**
 * Whether this phone lets Wayfare open its camera. On Android 7 to 9 the picker library also wants the storage permission,
 * which Wayfare doesn't have, so it refuses every time: there, take the photo with the phone's own camera and choose it.
 */
export const canOpenCamera = () => Platform.OS !== 'android' || Number(Platform.Version) >= 29;

/** Whether Wayfare asks "camera or library?" itself: not where the camera can't open, nor where the browser asks anyway. */
export const asksWhereFrom = () => canOpenCamera() && !BROWSER_ASKS_FOR_PHOTOS;

/** An iPhone's web page: its photo menu closes at once, and only then the phone gets the photos ready, which can take a while. */
export const IPHONE_HANDS_OVER = BROWSER_ASKS_FOR_PHOTOS && DEVICE === 'phone';

/** Said in the question, and without the question once a clip was picked. */
export const CLIPS_STAY_HERE = `Video clips stay on this ${DEVICE} (they are not backed up).`;

/**
 * The picker's own shrinking. On Android anything under 1 makes it open every photo in full size and write it anew, before
 * Wayfare opens it again to make it small: with ten photos that is most of the wait. 1 is a plain copy there.
 */
const PICKED_QUALITY = Platform.OS === 'android' ? 1 : 0.9;

const toPicked = async (a: ImagePicker.ImagePickerAsset): Promise<PickedPhoto> => ({
  uri: a.uri,
  width: a.width,
  height: a.height,
  takenAt: a.type === 'video' ? a.uri && (await videoFileTakenAt(a.uri)) || null : exifTakenAt(a.exif as Record<string, unknown> | null | undefined),
  video: a.type === 'video' ? { durationMs: a.duration ?? null, fileSize: a.fileSize ?? null, mimeType: a.mimeType ?? null } : undefined,
});

async function recordVideo(): Promise<PickedPhoto[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Camera permission is needed to record a clip.');
  const res = await holdLock(() =>
    ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: MAX_VIDEO_SECONDS, videoQuality: ImagePicker.UIImagePickerControllerQualityType.High })
  );
  if (res.canceled) return [];
  return Promise.all(res.assets.map(async a => ({ ...(await toPicked(a)), fromCamera: true })));
}

/**
 * What only the browser's picker (src/web/imagePicker.ts) knows. `forMoment`: the photos go into the journal, so they are made
 * smaller in the background from the start.
 */
type BrowserOnly = { forMoment?: boolean; onWaiting?: (waiting: boolean) => void };
type Options = { videos?: boolean; limit?: number; say?: (message: string) => void } & BrowserOnly;
const forTheBrowser = ({ forMoment, onWaiting }: BrowserOnly) => ({ ...(forMoment ? { readyAs: JOURNAL_PHOTO } : {}), ...(onWaiting ? { onWaiting } : {}) });

async function fromCamera(browser: BrowserOnly): Promise<PickedPhoto[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Camera permission is needed to take photos.');
  const res = await holdLock(() => ImagePicker.launchCameraAsync({ quality: PICKED_QUALITY, exif: true, ...forTheBrowser(browser) }));
  if (res.canceled) return [];
  return Promise.all(res.assets.map(async a => ({ ...(await toPicked(a)), fromCamera: true })));
}

// The system photo picker needs no library permission (Android Photo Picker / iOS PHPicker).
async function fromLibrary(limit: number, { videos, say, ...browser }: Options, onChosen?: () => void): Promise<PickedPhoto[]> {
  const res = await holdLock(() =>
    ImagePicker.launchImageLibraryAsync({
      mediaTypes: videos ? ['images', 'videos'] : ['images'],
      quality: PICKED_QUALITY,
      allowsMultipleSelection: limit > 1,
      selectionLimit: limit,
      exif: true,
      ...(onChosen ? { onChosen } : {}),
      ...forTheBrowser(browser),
    })
  );
  if (res.canceled) return [];
  // Only a browser: its window takes any number and any file.
  const { leftBehind = 0, unopened = 0 } = res as { leftBehind?: number; unopened?: number };
  const are = (n: number) => (n === 1 ? 'is' : 'are');
  if (leftBehind) say?.(`Up to ${limit} photo${limit === 1 ? '' : 's'} at once: the last ${leftBehind} ${are(leftBehind)} not added.`);
  else if (unopened) say?.(`${unopened} photo${unopened === 1 ? '' : 's'} can\u2019t be opened here and ${are(unopened)} not added.`);
  return Promise.all(res.assets.map(toPicked));
}

/**
 * Asks camera vs library, resolves with the picked photos (empty when cancelled). onPicking runs as
 * soon as a source is chosen, so the screen can show it's busy while the phone hands the photos over.
 * Where the browser asks by itself, its menu opens at once and onPicking waits until something was picked there.
 * `limit`: how many may be chosen at once. A phone's own picker stops there; of more chosen in a browser the first are taken,
 * and `say` tells how many were not. `onWaiting`: on an iPhone's web page, while its menu is open and while it hands the
 * photos over.
 */
export function pickPhotos(multiple = true, onPicking?: (source: PhotoSource) => void, opts: Options = {}): Promise<PickedPhoto[]> {
  opts = { ...opts, videos: Boolean(opts.videos) && VIDEO_ENABLED };
  const limit = multiple ? opts.limit ?? MAX_PHOTOS_PER_MOMENT : 1;
  return new Promise((resolve, reject) => {
    const go = (fn: () => Promise<PickedPhoto[]>, source: PhotoSource = 'camera') => () => { onPicking?.(source); fn().then(resolve, reject); };
    const library = go(() => fromLibrary(limit, opts), 'library');
    if (!canOpenCamera()) return library();
    if (!asksWhereFrom()) return void fromLibrary(limit, opts, () => onPicking?.('library')).then(resolve, reject);
    const cancel = { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve([]) };
    // Android shows at most three buttons (a fourth is silently dropped), so with clips on the camera
    // asks "photo or clip" in a second step.
    const camera = opts.videos
      ? () => Alert.alert('Camera', undefined, [{ text: 'Take photo', onPress: go(() => fromCamera(opts)) }, { text: 'Record a clip', onPress: go(recordVideo) }, cancel], { cancelable: true, onDismiss: () => resolve([]) })
      : go(() => fromCamera(opts));
    Alert.alert(opts.videos ? 'Add photos or a clip' : 'Add photos', opts.videos ? CLIPS_STAY_HERE : undefined, [
      { text: opts.videos ? 'Camera' : 'Take photo', onPress: camera },
      { text: 'Choose from library', onPress: library },
      cancel,
    ], { cancelable: true, onDismiss: () => resolve([]) });
  });
}

/**
 * Without the clips that can't be kept: too long, too big, or no room for them on the phone. `say` tells why. One recorded just
 * now is in no gallery yet: it goes there, so that it isn't lost.
 */
export async function goodClips(picked: PickedPhoto[], say: (problem: string) => void): Promise<PickedPhoto[]> {
  if (!picked.some(p => p.video)) return picked;
  let free = await FileSystem.getFreeDiskStorageAsync().catch(() => null);
  const problems: string[] = [];
  const kept: PickedPhoto[] = [];
  for (const p of picked) {
    if (p.video) {
      const size = p.video.fileSize ?? (await sizeOf(p.uri));
      const problem = videoProblem({ ...p.video, fileSize: size }) ?? roomProblem(size, free);
      if (problem) {
        const saved = p.fromCamera && (await copyFilesToGallery([p.uri]));
        problems.push(saved ? `${problem} It is in your gallery.` : problem);
        if (saved || !p.fromCamera) await dropPickedCopies([p]);
        continue;
      }
      if (free != null) free -= size ?? 0;
    }
    kept.push(p);
  }
  if (problems.length) say(problems.length > 1 ? `${problems.length} clips are not added. ${problems[0]}` : problems[0]);
  return kept;
}
const sizeOf = async (uri: string) => {
  const info = uri ? await FileSystem.getInfoAsync(uri).catch(() => null) : null;
  return info?.exists ? info.size : null;
};

/**
 * Android closed Wayfare while its camera or photo picker was open for a moment: what was taken or
 * picked, after the restart. Empty when there is nothing (the camera was closed without a photo).
 */
export async function latePhotos(source: PhotoSource, openedAt: number, known: string[]): Promise<PickedPhoto[]> {
  const fromCamera = source === 'camera' || undefined;
  try {
    const res = await ImagePicker.getPendingResultAsync();
    if (res && 'assets' in res && res.assets?.length) return await Promise.all(res.assets.map(async a => ({ ...(await toPicked(a)), fromCamera })));
  } catch {
    // Not handed over: the file the camera wrote, below.
  }
  if (!fromCamera || Platform.OS !== 'android') return [];
  const folder = `${FileSystem.cacheDirectory}ImagePicker/`;
  const names = await FileSystem.readDirectoryAsync(folder).catch(() => [] as string[]);
  const files: LeftFile[] = [];
  for (const name of names) {
    const info = await FileSystem.getInfoAsync(folder + name).catch(() => null);
    // modificationTime is in seconds.
    if (info?.exists && !info.isDirectory) files.push({ uri: folder + name, size: info.size, modifiedMs: info.modificationTime * 1000 });
  }
  const photo = cameraPhotoLeft(files, openedAt, known);
  if (!photo) return [];
  const video = isVideoUri(photo.uri) ? { durationMs: null, fileSize: photo.size, mimeType: null } : undefined;
  return [{ uri: photo.uri, takenAt: new Date(photo.modifiedMs).toISOString(), fromCamera, video }];
}
