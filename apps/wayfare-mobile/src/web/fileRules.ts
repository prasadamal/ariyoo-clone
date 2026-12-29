/** The plain rules behind fileSystem.ts and public/sw.js (tested in __tests__/fileRules.test.ts). */

/** What lies directly in a folder, by name, from the addresses of all files. */
export function namesIn(addresses: readonly string[], folder: string): string[] {
  const names = new Set<string>();
  for (const address of addresses) {
    if (!address.startsWith(folder)) continue;
    const rest = address.slice(folder.length).split('/')[0];
    if (!rest) continue;
    try {
      names.add(decodeURIComponent(rest));
    } catch {
      names.add(rest); // a stray % in a name: as written
    }
  }
  return [...names];
}

export const filePiece = (blob: Blob, position?: number, length?: number): Blob =>
  position == null && length == null ? blob : blob.slice(position ?? 0, length == null ? undefined : (position ?? 0) + length);

export function bytesToBase64(bytes: Uint8Array): string {
  let text = '';
  // In portions: a whole photo as arguments of one call is too many.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** Whether a file is one Wayfare keeps itself: in the phone app a file:, in a browser an address under /_files/. */
export const isKeptFile = (uri: string): boolean => uri.startsWith('file:') || /^https?:\/\/[^/]+(\/[^?#]*)?\/_files\/documents\//.test(uri);
