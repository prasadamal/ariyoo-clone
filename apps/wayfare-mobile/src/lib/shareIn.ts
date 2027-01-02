import { clipLimitMb, shrinkClipsSoon } from './clipShrink';
import { uuid } from './id';
import { deleteEntry, getTrip, updateTrip, upsertEntry, upsertEntryMedia } from './localDb';
import { persistJournalPhoto } from './media';
import { fitsInMoment } from './momentLimits';
import { sharedMedia, type SharedFile, type SharedIn } from './shareInRules';
import { addSharedNote } from './tripNotes';
import { persistVideo, roomProblem, videoProblem } from './video';
import * as FileSystem from 'expo-file-system/legacy';
import { DEVICE } from './device';

/**
 * Saves what another app shared as a moment in the journey: the words, plus its photos (backed up)
 * and clips (kept on this phone only), at the time the photos were taken when known. `said`: in plain
 * words what stayed out (a clip too long or too big, more than a moment holds). When a photo can't be
 * kept (a full phone), nothing is: Save can be tapped again without leaving two moments.
 */
export async function saveSharedMoment(tripId: string, body: string, shared: SharedIn, takenAt: string | null = null): Promise<{ entryId: string; said: string | null }> {
  const now = new Date().toISOString();
  // On the day the photos were taken (written into them by the camera), else now.
  const when = takenAt ?? now;
  const { media, said } = await whatFits(sharedMedia(shared));
  if (!media.length && !body.trim() && said) throw new Error(said);
  const entryId = uuid();
  await upsertEntry({
    id: entryId,
    trip_id: tripId,
    recorded_at: when,
    body: body.trim() || (media.length ? (media.every(m => m.mimeType?.startsWith('video')) ? '🎬' : '📷') : '📷'),
    mood: null,
    place_name: null,
    weather: null,
    region: null,
    country_code: null,
    latitude: null,
    longitude: null,
    altitude_m: null,
    sync_status: 'pending',
    updated_at: now,
  });
  try {
    for (const f of media) {
      const id = uuid();
      if (f.mimeType?.startsWith('video')) {
        const clip = await persistVideo(f.path, id);
        await upsertEntryMedia({ id, trip_id: tripId, entry_id: entryId, local_uri: clip.uri, storage_path: null, mime_type: clip.mimeType, sync_status: 'local', updated_at: new Date().toISOString() });
      } else {
        const photo = await persistJournalPhoto(f.path, id, { width: f.width ?? undefined, height: f.height ?? undefined });
        await upsertEntryMedia({ id, trip_id: tripId, entry_id: entryId, local_uri: photo.uri, storage_path: null, mime_type: photo.mimeType, sync_status: 'pending', updated_at: new Date().toISOString() });
      }
    }
  } catch (e) {
    await deleteEntry(entryId).catch(() => undefined);
    throw e;
  }
  // The copies the phone made for Wayfare while sharing; never the other app's own file.
  const copies = FileSystem.cacheDirectory;
  for (const f of media) if (copies && f.path.startsWith(copies)) await FileSystem.deleteAsync(f.path, { idempotent: true }).catch(() => undefined);
  if (media.some(isClip)) shrinkClipsSoon();
  return { entryId, said };
}

const isClip = (f: SharedFile) => Boolean(f.mimeType?.startsWith('video'));

/** Without the clips that can't be kept, and no more than a moment holds. */
async function whatFits(files: SharedFile[]): Promise<{ media: SharedFile[]; said: string | null }> {
  let free = files.some(isClip) ? await FileSystem.getFreeDiskStorageAsync().catch(() => null) : null;
  let problem: string | null = null;
  const good = files.filter(f => {
    if (!isClip(f)) return true;
    const size = Number(f.size) || null;
    const no = videoProblem({ durationMs: f.duration ?? null, fileSize: size }, clipLimitMb(f.path)) ?? roomProblem(size, free);
    if (no) problem = no;
    else if (free != null) free -= size ?? 0;
    return !no;
  });
  const { taken, said } = fitsInMoment(good, isClip, { photos: 0, clips: 0 });
  return { media: taken, said: problem ?? said };
}

/** Adds the shared words to the journey's notes. */
export async function saveSharedNote(tripId: string, note: string) {
  const trip = await getTrip(tripId);
  if (!trip) throw new Error(`That journey is no longer on this ${DEVICE}.`);
  await updateTrip(tripId, { notes: addSharedNote(trip.notes, note) });
}
