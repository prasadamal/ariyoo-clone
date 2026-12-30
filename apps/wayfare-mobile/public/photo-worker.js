/**
 * Makes photos smaller beside the page (src/web/besidePage.ts): the page can be touched and scrolled meanwhile, and two photos
 * really are worked on at the same time. Asked: { id, source, edge, quality, tile }. Answers { id, photo, tile }, or
 * { id, never: true } when this browser can't do it right, or { id, never: false } when it can't open this one photo.
 */

/** Two points beside each other, taken with a phone held upright: shown the right way they are one above the other. */
const HELD_UPRIGHT =
  '/9j/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/4AAQSkZJRgABAQAAAAAAAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////wAALCAABAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z';

/** Not every browser turns a photo upright here. Most photos of a phone need it. */
async function turnsPhotos() {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return false;
  const bytes = Uint8Array.from(atob(HELD_UPRIGHT), c => c.charCodeAt(0));
  const picture = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const right = picture.width === 1 && picture.height === 2;
  picture.close();
  return right && Boolean(new OffscreenCanvas(1, 1).getContext('2d'));
}
const able = turnsPhotos().catch(() => false);

function drawn(picture, width, height) {
  const canvas = new OffscreenCanvas(width, height);
  const draw = canvas.getContext('2d');
  // White behind see-through pictures, which would turn black in a JPEG.
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, width, height);
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(picture, 0, 0, width, height);
  return canvas;
}

async function asJpeg(canvas, quality) {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  // An iPhone keeps a canvas in memory until it is empty.
  canvas.width = 0;
  canvas.height = 0;
  if (blob.type !== 'image/jpeg' || !blob.size) throw new Error('no JPEG');
  return blob;
}

const at = (length, scale) => Math.max(1, Math.round(length * scale));

self.onmessage = async ({ data: { id, source, edge, quality, tile } }) => {
  if (!(await able)) return self.postMessage({ id, never: true });
  try {
    const picture = await createImageBitmap(source);
    const scale = Math.min(1, edge / Math.max(picture.width, picture.height));
    const large = drawn(picture, at(picture.width, scale), at(picture.height, scale));
    picture.close();
    // From the smaller one, by its short side: a tile is square.
    const less = Math.min(1, tile / Math.min(large.width, large.height));
    const small = drawn(large, at(large.width, less), at(large.height, less));
    self.postMessage({ id, photo: await asJpeg(large, quality), tile: await asJpeg(small, 0.7) });
  } catch {
    self.postMessage({ id, never: false });
  }
};
