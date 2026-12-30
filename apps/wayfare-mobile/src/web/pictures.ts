/** Opens pictures and clips in the browser: their size, a smaller JPEG, a still frame. */
import { shrinkBesidePage } from './besidePage';

/** A picture this browser doesn't know how to show (HEIC on most computers), or a damaged one. */
export class CannotOpen extends Error {
  constructor() {
    super('This photo can’t be opened here. Choose a JPEG or PNG photo.');
  }
}

async function opened<T>(source: Blob | string, use: (image: HTMLImageElement) => T | Promise<T>): Promise<T> {
  const address = typeof source === 'string' ? source : URL.createObjectURL(source);
  const image = new Image();
  try {
    image.src = address;
    await image.decode().catch(() => {
      // Some browsers refuse decode() for very large pictures that they can show.
      if (!image.naturalWidth) throw new CannotOpen();
    });
    if (!image.naturalWidth) throw new CannotOpen();
    return await use(image);
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(address);
  }
}

/** Width and height as it is seen (a phone photo lying on its side is turned upright). */
export const measurePicture = (source: Blob) => opened(source, image => ({ width: image.naturalWidth, height: image.naturalHeight }));

export async function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
  // An iPhone keeps a canvas in memory until it is empty.
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('This picture could not be made. Try again.');
  return blob;
}

function drawn(image: CanvasImageSource, width: number, height: number, white: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const draw = canvas.getContext('2d');
  if (!draw) throw new CannotOpen();
  if (white) {
    // White behind see-through pictures, which would turn black in a JPEG.
    draw.fillStyle = '#fff';
    draw.fillRect(0, 0, width, height);
  }
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(image, 0, 0, width, height);
  return canvas;
}

/** On a canvas of the size `fit` gives for it, on white. */
export const drawnAt = (source: Blob, fit: (width: number, height: number) => { width: number; height: number }) =>
  opened(source, image => {
    const { width, height } = fit(image.naturalWidth, image.naturalHeight);
    return drawn(image, width, height, true);
  });

/** Width and height with the long side at most `edge`; never larger than it was. */
export function fitted(width: number, height: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * A photo in the size it is kept, and a very small one for its tile, as JPEGs. Opened only once: that is what takes the time.
 * Only the picture is left: the place and phone written inside a photo are not copied.
 */
export const shrink = async (source: Blob, edge: number, quality: number, tile: number) => (await shrinkBesidePage(source, edge, quality, tile)) ?? shrinkHere(source, edge, quality, tile);

const shrinkHere = (source: Blob, edge: number, quality: number, tile: number) =>
  opened(source, async image => {
    const size = fitted(image.naturalWidth, image.naturalHeight, edge);
    const large = drawn(image, size.width, size.height, true);
    // From the smaller one, by its short side: a tile is square.
    const small = fitted(size.width, size.height, (tile * Math.max(size.width, size.height)) / Math.min(size.width, size.height));
    const tileCanvas = drawn(large, small.width, small.height, true);
    return { photo: await canvasToBlob(large, 'image/jpeg', quality), tile: await canvasToBlob(tileCanvas, 'image/jpeg', 0.7) };
  });

/** Drawn again at this size. Only the picture is left: the place and phone written inside a photo are not copied. */
export const redraw = (source: Blob, width: number, height: number, type: string, quality: number) =>
  opened(source, image => canvasToBlob(drawn(image, width, height, type === 'image/jpeg'), type, quality));

async function openedVideo<T>(source: Blob, use: (video: HTMLVideoElement) => Promise<T>, otherwise: T): Promise<T> {
  const address = URL.createObjectURL(source);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const ready = new Promise<boolean>(resolve => {
      video.onloadeddata = () => resolve(true);
      video.onerror = () => resolve(false);
      setTimeout(() => resolve(video.readyState >= 1), 8000);
    });
    video.src = address;
    video.load();
    return (await ready) ? await use(video) : otherwise;
  } catch {
    return otherwise;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(address);
  }
}

/** Size and length of a clip; no length when the browser can't tell. */
export const measureVideo = (source: Blob) =>
  openedVideo<{ width: number; height: number; seconds: number | null }>(
    source,
    async video => ({ width: video.videoWidth, height: video.videoHeight, seconds: Number.isFinite(video.duration) ? video.duration : null }),
    { width: 0, height: 0, seconds: null }
  );

/** One frame of a clip as a JPEG; null when the browser can't show it. */
export const videoFrame = (source: Blob, atSeconds: number, quality: number) =>
  openedVideo<{ blob: Blob; width: number; height: number } | null>(
    source,
    async video => {
      const sought = new Promise<void>(resolve => {
        video.onseeked = () => resolve();
        setTimeout(resolve, 4000);
      });
      video.currentTime = Math.min(atSeconds, Number.isFinite(video.duration) ? video.duration / 2 : atSeconds);
      await sought;
      const width = Math.min(video.videoWidth, 1280);
      const height = Math.round((video.videoHeight * width) / Math.max(1, video.videoWidth));
      if (!width || !height) return null;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
      return { blob: await canvasToBlob(canvas, 'image/jpeg', quality), width, height };
    },
    null
  );
