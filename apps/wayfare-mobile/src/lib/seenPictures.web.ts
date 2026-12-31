/** Copies of photos seen from the cloud, kept by the offline helper (public/sw.js, the same name). */
export async function forgetSeenPictures(): Promise<void> {
  await globalThis.caches?.delete('wayfare-seen-photos');
}
