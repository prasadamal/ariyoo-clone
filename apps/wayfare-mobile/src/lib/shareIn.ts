import { uuid } from './id';
import { deleteEntry, getTrip, updateTrip, upsertEntry, upsertEntryMedia } from './localDb';
import { persistJournalPhoto } from './media';
import { MAX_PHOTOS_PER_MOMENT, sharedMedia, type SharedIn } from './shareInRules';
import { addSharedNote } from './tripNotes';
import { persistVideo, videoProblem } from './video';
import { DEVICE } from './device';

/**
 * Saves what another app shared as a moment in the journey: the words, plus its photos (backed up)
 * and clips (kept on this phone only), at the time the photos were taken when known. Returns how
 * many files were skipped (too long or too big). When a photo can't be kept (a full phone), nothing
 * is: Save can be tapped again without leaving two moments.
 */
export async function saveSharedMoment(tripId: string, body: string, shared: SharedIn, takenAt: string | null = null): Promise<{ entryId: string; skipped: number }> {
  const now = new Date().toISOString();
  // On the day the photos were taken (written into them by the camera), else now.
  const when = takenAt ?? now;
  const media = sharedMedia(shared);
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
  let skipped = 0;
  try {
    for (const f of media.slice(0, MAX_PHOTOS_PER_MOMENT)) {
      const id = uuid();
      if (f.mimeType?.startsWith('video')) {
        if (videoProblem({ durationMs: f.duration ?? null, fileSize: f.size ?? null })) {
          skipped += 1;
          continue;
        }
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
  return { entryId, skipped };
}

/** Adds the shared words to the journey's notes. */
export async function saveSharedNote(tripId: string, note: string) {
  const trip = await getTrip(tripId);
  if (!trip) throw new Error(`That journey is no longer on this ${DEVICE}.`);
  await updateTrip(tripId, { notes: addSharedNote(trip.notes, note) });
}
