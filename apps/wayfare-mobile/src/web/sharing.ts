/** Sending a file from a browser: takes the place of expo-sharing there (metro.config.js). */
import { showDialog } from './dialog';
import { readFile } from './fileSystem';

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

/** The phone's own share sheet with the file in it. Without one (most computers) the file is downloaded. */
export async function shareFile(file: File): Promise<void> {
  if (!navigator.canShare?.({ files: [file] })) return download(file);
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    const name = (error as Error)?.name;
    // Put away, or one is already open.
    if (name === 'AbortError' || name === 'InvalidStateError') return;
    // Safari opens the sheet only within a few seconds of a tap, and drawing the picture took longer: tap once more.
    if (name === 'NotAllowedError') {
      const picture = file.type.startsWith('image/');
      const which = await showDialog(picture ? 'Your picture is ready' : 'Your file is ready', undefined, [{ text: 'Not now', style: 'cancel' }, { text: 'Save' }, { text: 'Share' }], true);
      if (which === 1) download(file);
      if (which === 2) await navigator.share({ files: [file] }).catch(() => undefined);
      return;
    }
    download(file);
  }
}

export async function shareAsync(uri: string, options: Options = {}): Promise<void> {
  const blob = await readFile(uri);
  const type = options.mimeType ?? blob.type;
  await shareFile(new File([blob], fileNameFor(options.dialogTitle, uri, type), { type }));
}
