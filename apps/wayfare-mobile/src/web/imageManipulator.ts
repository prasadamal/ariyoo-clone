/** Makes photos smaller in a browser: the part of expo-image-manipulator that Wayfare uses (metro.config.js). */
import { uuid } from '../lib/id';
import { cacheDirectory, readFile, writeFile } from './fileSystem';
import { canvasToBlob, drawnAt, measurePicture, redraw } from './pictures';

export enum SaveFormat {
  JPEG = 'jpeg',
  PNG = 'png',
  WEBP = 'webp',
}

class Picture {
  /** `drawn`: it is on a canvas already, in its new size. */
  constructor(private source: Blob, readonly width: number, readonly height: number, private drawn: HTMLCanvasElement | null = null) {}
  async saveAsync({ compress = 1, format = SaveFormat.JPEG }: { compress?: number; format?: SaveFormat } = {}) {
    const uri = `${cacheDirectory}ImageManipulator/${uuid()}.${format === SaveFormat.JPEG ? 'jpg' : format}`;
    const canvas = this.drawn;
    this.drawn = null;
    await writeFile(uri, await (canvas ? canvasToBlob(canvas, `image/${format}`, compress) : redraw(this.source, this.width, this.height, `image/${format}`, compress)));
    return { uri, width: this.width, height: this.height };
  }
  release() {
    // An iPhone keeps a canvas in memory until it is empty.
    if (this.drawn) this.drawn.width = this.drawn.height = 0;
    this.drawn = null;
  }
}

class Context {
  private wanted: { width?: number | null; height?: number | null } | null = null;
  constructor(private uri: string) {}
  resize(size: { width?: number | null; height?: number | null }) {
    this.wanted = size;
    return this;
  }
  async renderAsync() {
    const source = await readFile(this.uri);
    const { wanted } = this;
    if (!wanted?.width && !wanted?.height) {
      const { width, height } = await measurePicture(source);
      return new Picture(source, width, height);
    }
    // Drawn while it is open: opening a large photo is what takes the time. (White behind it: Wayfare only makes JPEGs.)
    const canvas = await drawnAt(source, (width, height) => {
      const scale = wanted.width ? wanted.width / width : wanted.height! / height;
      return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    });
    return new Picture(source, canvas.width, canvas.height, canvas);
  }
  release() {}
}

export const ImageManipulator = { manipulate: (uri: string) => new Context(uri) };
