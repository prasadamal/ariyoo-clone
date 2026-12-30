/**
 * Photos just picked for a moment, made ready in the background: opened once, two at a time, and kept in the journal's size
 * together with a small picture for the tile. The page that shows them doesn't wait, and Save finds them done.
 * The tiles matter too: thirty photos straight from the camera, all shown at once, fill an iPhone's memory.
 */
import { comesLater, whenHere, writeFile } from './fileSystem';
import { shrink } from './pictures';

/** Two large photos open at a time: more is too much for an older iPhone's memory. */
const AT_ONCE = 2;
const TILE = 240;

const queue: (() => Promise<void>)[] = [];
let working = 0;
/** Addresses of the small pictures, for as long as this page is open. */
const tiles = new Map<string, string>();

function next() {
  while (working < AT_ONCE && queue.length) {
    working += 1;
    void queue.shift()!().finally(() => {
      working -= 1;
      // A breath for the page between two photos.
      setTimeout(next, 0);
    });
  }
}

/** This photo will be a small JPEG under `uri`. Until then, whoever reads that address waits for it. */
export function makeReady(uri: string, file: Blob, size: { edge: number; quality: number }) {
  comesLater(
    uri,
    new Promise<void>((resolve, reject) => {
      queue.push(async () => {
        try {
          const { photo, tile } = await shrink(file, size.edge, size.quality, TILE);
          await writeFile(uri, photo);
          tiles.set(uri, URL.createObjectURL(tile));
          resolve();
        } catch (error) {
          reject(error);
        }
      });
      setTimeout(next, 0);
    })
  );
}

/** What a tile shows: the small picture, nothing while it is being made, or (after a reload) the photo itself. */
export const tileOf = (uri: string): string | undefined => tiles.get(uri) ?? (whenHere(uri) ? undefined : uri);
