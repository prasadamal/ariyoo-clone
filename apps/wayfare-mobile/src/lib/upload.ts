import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { supabaseAnonKey, supabaseUrl } from '../config';
import { inOneQuestion, keptAddress } from './cloudPicture';
import { msSince } from './phoneClock';
import { signedInSession, supabase } from './supabase';

export type PreparedImage = { uri: string; width: number; height: number; mimeType: 'image/jpeg' };

/**
 * On Android a photo is opened no larger than it is needed. Opening all of it first (12 to 200 megapixels, 50 MB of memory
 * and more) took most of the time, and the largest ones didn't fit into a cheap phone's memory at all. Null: it can't be
 * opened this way (a moving picture), so the usual way has to do.
 */
async function openedSmall(uri: string, maxEdge: number, quality: number): Promise<PreparedImage | null> {
  if (Platform.OS !== 'android') return null;
  let small: Awaited<ReturnType<typeof Image.loadAsync>> | null = null;
  try {
    small = await Image.loadAsync({ uri }, { maxWidth: maxEdge, maxHeight: maxEdge });
    const context = ImageManipulator.manipulate(small);
    const image = await context.renderAsync();
    if (Math.max(image.width, image.height) > maxEdge) return null;
    const out = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
    context.release();
    return { uri: out.uri, width: out.width, height: out.height, mimeType: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    small?.release();
  }
}

/**
 * Resizes (long edge ≤ maxEdge) and re-encodes to JPEG: HEIC-safe and upload-friendly.
 * Pass the picker's width/height when known to skip a decode.
 */
export async function prepareImage(
  uri: string,
  maxEdge = 1600,
  quality = 0.72,
  size?: { width?: number; height?: number }
): Promise<PreparedImage> {
  const small = await openedSmall(uri, maxEdge, quality);
  if (small) return small;
  const context = ImageManipulator.manipulate(uri);
  try {
    let width = size?.width ?? 0;
    let height = size?.height ?? 0;
    if (!width || !height) {
      const probeContext = ImageManipulator.manipulate(uri);
      const probe = await probeContext.renderAsync();
      width = probe.width;
      height = probe.height;
      probe.release();
      probeContext.release();
    }
    if (Math.max(width, height) > maxEdge) context.resize(width >= height ? { width: maxEdge } : { height: maxEdge });
    const image = await context.renderAsync();
    const out = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
    image.release();
    return { uri: out.uri, width: out.width, height: out.height, mimeType: 'image/jpeg' };
  } finally {
    context.release();
  }
}

/** Copies a cache file (picker / recorder output) into durable app storage. */
export async function persistFile(uri: string, folder: string, fileName: string) {
  const dir = `${FileSystem.documentDirectory}${folder}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
  const dest = `${dir}${fileName}`;
  await FileSystem.copyAsync({ from: uri, to: dest });
  return dest;
}

/** Streams a local file to Supabase Storage (no base64 / ArrayBuffer in JS memory). */
export async function uploadFile(params: {
  bucket: string;
  path: string;
  localUri: string;
  contentType: string;
  upsert?: boolean;
}) {
  if (!supabase) throw new Error('Cloud is not configured');
  const { access_token: token } = await signedInSession('Sign in to upload');
  const info = await FileSystem.getInfoAsync(params.localUri);
  if (!info.exists) throw new Error('File is no longer on this device');
  const url = `${supabaseUrl}/storage/v1/object/${params.bucket}/${params.path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const res = await FileSystem.uploadAsync(url, params.localUri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supabaseAnonKey,
      'Content-Type': params.contentType,
      'x-upsert': params.upsert === false ? 'false' : 'true',
      'cache-control': '3600',
    },
  });
  if (res.status < 200 || res.status >= 300) {
    let message = `Upload failed (${res.status})`;
    try {
      const body = JSON.parse(res.body);
      message = body.message || body.error || message;
    } catch {
      // keep generic message
    }
    throw new Error(message);
  }
  return params.path;
}

export function publicUrl(bucket: string, path: string | null | undefined) {
  if (!path || !supabase) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

const signedCache = new Map<string, { url: string; at: number; goodFor: number }>();
const PASS_SECONDS = 3600;

const ask = inOneQuestion(async (bucket, paths) => {
  const { data, error } = await supabase!.storage.from(bucket).createSignedUrls(paths, PASS_SECONDS);
  return error ? [] : data ?? [];
});

/** Signed URL for private buckets, cached for most of its lifetime. Null: no signal, or no such file. */
export async function signedUrl(bucket: string, path: string) {
  if (!supabase) return null;
  const key = `${bucket}/${path}`;
  const hit = signedCache.get(key);
  if (hit && msSince(hit.at) < hit.goodFor) return hit.url;
  const url = await ask(bucket, path);
  if (url) signedCache.set(key, { url, at: Date.now(), goodFor: (PASS_SECONDS - 300) * 1000 });
  return url;
}

/** The address of a photo seen before, for when nobody can be asked for a pass: it opens only from what is kept here. */
export const keptUrl = (bucket: string, path: string) => (supabaseUrl ? keptAddress(supabaseUrl, bucket, path) : null);
