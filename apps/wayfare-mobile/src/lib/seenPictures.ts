import { Image } from 'expo-image';

/** Copies of photos seen from the cloud, kept so they open faster. */
export async function forgetSeenPictures(): Promise<void> {
  // Both, also when one of them says no.
  const done = await Promise.allSettled([Image.clearDiskCache(), Image.clearMemoryCache()]);
  const refused = done.find(r => r.status === 'rejected');
  if (refused) throw (refused as PromiseRejectedResult).reason;
}
