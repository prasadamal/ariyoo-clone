/** Makes photos smaller in a browser: the part of expo-image-manipulator that Wayfare uses (metro.config.js). */
import { uuid } from '../lib/id';
import { cacheDirectory, readFile, writeFile } from './fileSystem';
import { measurePicture, redraw } from './pictures';

export enum SaveFormat {
  JPEG = 'jpeg',
  PNG = 'png',
  WEBP = 'webp',
}

class Picture {
  constructor(private source: Blob, readonly width: number, readonly height: number) {}
  async saveAsync({ compress = 1, format = SaveFormat.JPEG }: { compress?: number; format?: SaveFormat } = {}) {
    const uri = `${cacheDirectory}ImageManipulator/${uuid()}.${format === SaveFormat.JPEG ? 'jpg' : format}`;
    await writeFile(uri, await redraw(this.source, this.width, this.height, `image/${format}`, compress));
    return { uri, width: this.width, height: this.height };
  }
  release() {}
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
    const { width, height } = await measurePicture(source);
    const scale = this.wanted?.width ? this.wanted.width / width : this.wanted?.height ? this.wanted.height / height : 1;
    return new Picture(source, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }
  release() {}
}

export const ImageManipulator = { manipulate: (uri: string) => new Context(uri) };
