import { shrinkClipsSoon } from '../../lib/clipShrink';
import type { HerePlace } from '../../lib/herePlace';
import { toDayString } from '../../lib/format';
import { pinFitsMoment } from '../../lib/fixTrust';
import { upsertEntry, upsertEntryMedia, upsertExpense, type LocalEntryMedia, type LocalExpense, type LocalTrip } from '../../lib/localDb';
import { inOrder } from '../../lib/inOrder';
import { dropPickedCopies } from '../../lib/localFiles';
import { persistJournalPhoto } from '../../lib/media';
import type { SortMoment } from '../../lib/momentSort';
import type { FoundPlace } from '../../lib/reverseGeocode';
import { ON_WEB } from '../../lib/onTheWeb';
import { saveCameraPhotos } from '../../lib/saveToGallery';
import { persistVideo } from '../../lib/video';
import type { VoiceDraft } from '../../lib/voiceNote';
import type { MomentMoney } from './MoneySheet';
import type { PickedPhoto } from './photoPicker';

/** Writing a moment into this phone's journal: shared by the moment box and by photos sorted into several moments. */

type Kept = Pick<LocalEntryMedia, 'id' | 'local_uri' | 'mime_type' | 'sync_status'>;

/** Copies a picked photo or clip into Wayfare's own storage. */
export async function keepPhoto(p: PickedPhoto, id: string): Promise<Kept> {
  if (p.video) {
    // Video clips stay on this phone: 'local' rows are never uploaded or replaced by a sync.
    const clip = await persistVideo(p.uri, id);
    return { id, local_uri: clip.uri, mime_type: clip.mimeType, sync_status: 'local' };
  }
  const stored = await persistJournalPhoto(p.uri, id, p);
  return { id, local_uri: stored.uri, mime_type: stored.mimeType, sync_status: 'pending' };
}

/** Copies them two at a time, in their order. One at a time in a browser: an older iPhone hasn't the memory for more. */
export const keepPhotos = <P extends PickedPhoto>(photos: readonly P[], idFor: (p: P) => string, kept: (file: Kept) => Promise<void> | void) =>
  inOrder(photos, p => keepPhoto(p, idFor(p)), kept, ON_WEB ? 1 : 2);

/**
 * The moment has them now: those just taken go to the gallery too (Settings), and the picker's copies are thrown away.
 * Only then are its clips made smaller, so that the gallery gets them as they were recorded.
 */
export const photosKept = (photos: readonly PickedPhoto[]) =>
  void saveCameraPhotos([...photos])
    .then(() => dropPickedCopies([...photos]))
    .finally(() => photos.some(p => p.video) && shrinkClipsSoon());

export const voiceFile = (v: VoiceDraft): Kept => ({ id: v.id, local_uri: v.uri, mime_type: v.mime ?? 'audio/m4a', sync_status: 'pending' });

export const attachFile = (tripId: string, entryId: string, file: Kept, at = new Date()) =>
  upsertEntryMedia({ ...file, trip_id: tripId, entry_id: entryId, storage_path: null, updated_at: at.toISOString() });

/** The money of a moment: an expense tied to it, on the moment's day in local time, not the UTC one. */
export const momentExpense = (trip: LocalTrip, id: string, entryId: string, money: MomentMoney, at: string): LocalExpense => ({
  id,
  trip_id: trip.id,
  category: money.category,
  amount: money.amount,
  currency: trip.currency || 'INR',
  note: null,
  spent_on: toDayString(new Date(at)),
  paid_by: null,
  split_with: '[]',
  entry_id: entryId,
  sync_status: 'pending',
  updated_at: new Date().toISOString(),
});

/** What a moment without words says. */
export function wordsFor(m: { text: string; photos: readonly PickedPhoto[]; voices: readonly unknown[]; money: unknown; place: { name: string | null } | null }): string {
  if (m.text.trim()) return m.text.trim();
  if (m.photos.length) return m.photos.every(p => p.video) ? '🎬' : '📷';
  return m.voices.length ? '🎙 Voice note' : m.money ? '💰' : `📍 ${m.place?.name ?? 'Checked in'}`;
}

/**
 * The point of a tapped pin. A trustworthy reading keeps it, which is what marks the moment verified, but only on a moment
 * dated around when it was read (not one put on an earlier day).
 */
export function pointOf(pin: FoundPlace | HerePlace | null, at: string) {
  const here = pin && 'verified' in pin && pin.verified && pinFitsMoment(pin.fixedAt, at) ? pin : null;
  return here?.latitude != null && here.longitude != null ? { latitude: here.latitude, longitude: here.longitude, altitude: here.altitude } : null;
}

/**
 * One of several moments, whole. Its files are copied first, which is where a full phone or a photo that is gone says no:
 * then nothing of it is in the journal yet, and it can simply be tried again. Every row has its id already, so a second try,
 * also after Android closed the app halfway, writes the same moment and not another one.
 */
export async function storeMoment(trip: LocalTrip, m: SortMoment, at: string, onFile?: () => void) {
  const files: Kept[] = [];
  await keepPhotos(m.photos, p => p.id, file => {
    files.push(file);
    onFile?.();
  });
  files.push(...m.voices.map(voiceFile));
  const point = pointOf(m.place, at);
  await upsertEntry({
    id: m.id,
    trip_id: trip.id,
    recorded_at: at,
    body: wordsFor(m),
    mood: m.mood || null,
    place_name: m.place?.name ?? null,
    weather: null,
    region: m.place?.region ?? null,
    country_code: m.place?.countryCode ?? null,
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
    altitude_m: point?.altitude ?? null,
    sync_status: 'pending',
    updated_at: new Date().toISOString(),
  });
  // A moment shows its files by the time they were written: a millisecond apart keeps them in the order taken.
  const from = Date.now() - files.length;
  for (const [i, f] of files.entries()) await attachFile(trip.id, m.id, f, new Date(from + i));
  if (m.money) await upsertExpense(momentExpense(trip, m.expenseId, m.id, m.money, at));
}
