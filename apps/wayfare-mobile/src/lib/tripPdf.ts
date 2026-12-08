import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { dayCount, formatDateRange, formatKm, toDayString } from './format';
import { buildJournalHtml, type JournalMoment } from './journalPdfHtml';
import { listEntries, listTripMedia, type LocalTrip } from './localDb';
import { isPhoto, resolveMediaUri } from './media';
import { stripRich } from './richText';
import { tripCoverUri } from './tripCover';
import { computeTripStats } from './tripStats';
import { splitTranscripts } from './transcript';

/** Keeps the PDF small enough to make on a phone: at most this many photos, each shrunk for print. */
const MAX_PHOTOS = 60;

/** A local photo as print-ready data (smaller copy), or a web address for photos only in the cloud. */
async function printable(uri: string): Promise<string | null> {
  if (/^https:\/\//.test(uri)) return uri;
  try {
    const ctx = ImageManipulator.manipulate(uri);
    ctx.resize({ width: 1200 });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    img.release();
    ctx.release();
    if (out.base64) return `data:image/jpeg;base64,${out.base64}`;
    const b64 = await FileSystem.readAsStringAsync(out.uri, { encoding: FileSystem.EncodingType.Base64 });
    return `data:image/jpeg;base64,${b64}`;
  } catch {
    return null;
  }
}

/** The whole journey as a printable book (cover, one page per day, a closing page; never money); opens the share sheet. */
export async function exportTripJournalPdf(trip: LocalTrip) {
  const [entries, media, stats, coverUri] = await Promise.all([
    listEntries(trip.id),
    listTripMedia(trip.id),
    computeTripStats(trip.id, trip),
    tripCoverUri(trip).catch(() => null),
  ]);

  const photosByEntry = new Map<string, string[]>();
  for (const m of media.filter(m => isPhoto(m.mime_type)).slice(0, MAX_PHOTOS)) {
    const uri = await resolveMediaUri(m).catch(() => null);
    const src = uri ? await printable(uri) : null;
    if (src) photosByEntry.set(m.entry_id, [...(photosByEntry.get(m.entry_id) ?? []), src]);
  }

  // Oldest first, like reading a diary.
  const moments: JournalMoment[] = [...entries]
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
    .map(e => {
      const at = new Date(e.recorded_at);
      const { typed, said } = splitTranscripts(e.body && e.body !== '📷' ? stripRich(e.body) : '');
      return {
        day: toDayString(at),
        time: at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
        place: e.place_name,
        text: typed,
        said,
        meta: [e.mood ?? '', e.weather ?? ''].filter(Boolean),
        photos: photosByEntry.get(e.id) ?? [],
      };
    })
    .filter(m => m.text || m.said.length || m.photos.length || m.place);

  const days = dayCount(trip.starts_on, trip.ends_on);
  const html = buildJournalHtml({
    title: trip.title,
    subtitle: [trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · '),
    stats: [
      days > 0 ? `${days} ${days === 1 ? 'day' : 'days'}` : '',
      `${stats.entryCount} ${stats.entryCount === 1 ? 'moment' : 'moments'}`,
      stats.photoCount ? `${stats.photoCount} ${stats.photoCount === 1 ? 'photo' : 'photos'}` : '',
      stats.distanceKm >= 0.5 ? `${formatKm(stats.distanceKm)} travelled` : '',
    ].filter(Boolean),
    cover: coverUri ? await printable(coverUri) : null,
    startsOn: trip.starts_on,
    moments,
  });

  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${trip.title} journal`, UTI: 'com.adobe.pdf' });
  }
  return uri;
}
