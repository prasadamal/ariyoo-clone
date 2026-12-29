import { readFile } from '../web/fileSystem';
import { shareFiles } from '../web/sharing';

/** A browser can't write to the gallery. The share sheet can ("Save 3 Images" on an iPhone); a computer downloads them. */
export const canKeepFiles = () => true;

export async function keepFiles(uris: string[]): Promise<number> {
  const files: File[] = [];
  for (const [i, uri] of uris.entries()) {
    const blob = await readFile(uri).catch(() => null);
    const extension = /\.([a-z0-9]{2,4})$/i.exec(uri)?.[1]?.toLowerCase() ?? (blob?.type.startsWith('video/') ? 'mp4' : 'jpg');
    if (blob) files.push(new File([blob], `wayfare-${i + 1}.${extension}`, { type: blob.type }));
  }
  if (!files.length) return 0;
  return (await shareFiles(files)) ? files.length : 0;
}
