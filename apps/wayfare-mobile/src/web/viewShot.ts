/** Draws a card (wrapped, recap, passport, link card) as a picture in a browser: in place of react-native-view-shot. */
import type { RefObject } from 'react';
import { uuid } from '../lib/id';
import { cacheDirectory, writeFile } from './fileSystem';
import { canvasToBlob } from './pictures';

type Options = { format?: 'png' | 'jpg' | 'webm'; quality?: number; result?: string; width?: number; height?: number };

export async function captureRef(target: RefObject<unknown> | unknown, options: Options = {}): Promise<string> {
  const element = (target && typeof target === 'object' && 'current' in target ? (target as RefObject<unknown>).current : target) as HTMLElement | null;
  if (!element) throw new Error('Nothing to draw');
  // Loaded only now: most visits never make a picture.
  const { default: html2canvas } = await import('html2canvas-pro');
  const wide = element.getBoundingClientRect().width || 1;
  const scale = options.width ? options.width / wide : Math.max(2, Math.min(3, window.devicePixelRatio || 2));
  let canvas = await html2canvas(element, { useCORS: true, backgroundColor: options.format === 'jpg' ? '#ffffff' : null, scale, logging: false, imageTimeout: 8000 });
  if (options.width && options.height && (canvas.width !== options.width || canvas.height !== options.height)) {
    const exact = document.createElement('canvas');
    exact.width = options.width;
    exact.height = options.height;
    const draw = exact.getContext('2d');
    if (!draw) throw new Error('This picture could not be made. Try again.');
    draw.imageSmoothingQuality = 'high';
    draw.drawImage(canvas, 0, 0, options.width, options.height);
    canvas = exact;
  }
  const jpeg = options.format === 'jpg';
  const uri = `${cacheDirectory}Pictures/${uuid()}.${jpeg ? 'jpg' : 'png'}`;
  await writeFile(uri, await canvasToBlob(canvas, jpeg ? 'image/jpeg' : 'image/png', options.quality ?? 1));
  return uri;
}

export const releaseCapture = () => undefined;
export default { captureRef, releaseCapture };
