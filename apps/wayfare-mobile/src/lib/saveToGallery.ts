import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { holdLock } from './lockHold';
import { galleryCopyOn, photosToCopy } from './galleryCopyRules';

/**
 * "Save photos I take to my gallery": on unless switched off. Only photos taken with Wayfare's camera
 * are copied, and only once their moment is saved (a photo removed or a moment discarded is never
 * copied; photos chosen from the gallery are already there).
 */
const KEY = 'wayfare_save_camera_photos_v1';

/**
 * Whether this phone can take the copy without Wayfare asking for storage access. Android 11 and
 * later let an app add its own photos to the shared Pictures with no permission; older Android needs
 * the storage permission, which Wayfare doesn't ask for, so the setting isn't offered there.
 */
export function canCopyToGallery(): boolean {
  if (Platform.OS === 'android') return Number(Platform.Version) >= 30;
  return Platform.OS === 'ios';
}

export async function saveCameraPhotosEnabled(): Promise<boolean> {
  try { return galleryCopyOn(await AsyncStorage.getItem(KEY)); } catch { return true; }
}

export async function setSaveCameraPhotosEnabled(on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY, on ? 'on' : 'off');
}

/** Copies them to the phone's gallery. Never throws: a refusal or error leaves the moment as it is. */
export async function saveCameraPhotos(photos: { uri: string; fromCamera?: boolean; video?: unknown }[]): Promise<number> {
  const list = photosToCopy(photos);
  if (!list.length || !canCopyToGallery()) return 0;
  try {
    if (!(await saveCameraPhotosEnabled())) return 0;
  } catch {
    return 0;
  }
  return copyFilesToGallery(list.map(p => p.uri));
}

/**
 * Adds these files (photos or video clips) to the phone's gallery, whatever the camera setting says:
 * used when the person asks to keep phone-only covers and clips before removing journals.
 * Returns how many were copied. Never throws.
 */
export async function copyFilesToGallery(uris: string[]): Promise<number> {
  if (!uris.length || !canCopyToGallery()) return 0;
  try {
    let n = 0;
    if (Platform.OS === 'android') {
      // Added straight to the shared Pictures (MediaStore): no permission, and nothing of the gallery is read.
      const { Asset } = await import('expo-media-library');
      for (const uri of uris) {
        try { await Asset.create(uri); n += 1; } catch { /* skip this one */ }
      }
      return n;
    }
    const MediaLibrary = await import('expo-media-library/legacy');
    // Add-only: Wayfare never asks to read your photo library.
    const perm = await holdLock(() => MediaLibrary.requestPermissionsAsync(true));
    if (!perm.granted) return 0;
    for (const uri of uris) {
      try { await MediaLibrary.saveToLibraryAsync(uri); n += 1; } catch { /* skip this one */ }
    }
    return n;
  } catch {
    return 0;
  }
}
