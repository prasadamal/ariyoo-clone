/** Sending a file from a browser: takes the place of expo-sharing there (metro.config.js). */
import { showDialog } from './dialog';
import { readFile } from './fileSystem';
import { openShareSheet, stuck } from './shareSheet';

type Options = { mimeType?: string; dialogTitle?: string; UTI?: string };

export const isAvailableAsync = async () => typeof document !== 'undefined';

const NAMES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/gpx+xml': 'gpx', 'text/calendar': 'ics' };

/** "Spiti with the gang" → spiti-with-the-gang.png */
export function fileNameFor(title: string | undefined, uri: string, type: string): string {
  const own = /([^/]+\.(?:gpx|ics|pdf|json|txt))$/i.exec(uri)?.[1];
  if (own) return decodeURIComponent(own);
  const name = (title ?? 'wayfare').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'wayfare';
  return `${name}.${NAMES[type] ?? 'bin'}`;
}

export function download(file: File) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

async function downloadAll(files: File[]): Promise<true> {
  for (const [i, file] of files.entries()) {
    // Browsers drop downloads that start at the same moment.
    if (i) await new Promise(resolve => setTimeout(resolve, 400));
    download(file);
  }
  return true;
}

/**
 * The phone's own share sheet with the files in it. Without one (most computers) they are downloaded. Answers whether they
 * went anywhere: false when the sheet was put away.
 */
export async function shareFiles(files: File[]): Promise<boolean> {
  if (!navigator.canShare?.({ files })) return downloadAll(files);
  try {
    await openShareSheet({ files });
    return true;
  } catch (error) {
    const name = (error as Error)?.name;
    // Put away, or one is already open.
    if (name === 'AbortError' || (name === 'InvalidStateError' && !stuck(error))) return false;
    // Safari opens the sheet only within a few seconds of a tap, and drawing the picture took longer: tap once more.
    if (name === 'NotAllowedError') {
      const ready = files.length > 1 ? 'Your files are ready' : files[0].type.startsWith('image/') ? 'Your picture is ready' : 'Your file is ready';
      const which = await showDialog(ready, undefined, [{ text: 'Not now', style: 'cancel' }, { text: 'Save' }, { text: 'Share' }], true);
      if (which === 1) return downloadAll(files);
      return which === 2 && openShareSheet({ files }).then(() => true, () => false);
    }
    return downloadAll(files);
  }
}

export async function shareAsync(uri: string, options: Options = {}): Promise<void> {
  const blob = await readFile(uri);
  const type = options.mimeType ?? blob.type;
  await shareFiles([new File([blob], fileNameFor(options.dialogTitle, uri, type), { type })]);
}
