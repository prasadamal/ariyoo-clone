import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { formatMoney } from './currencyMath';
import { formatDateRange, formatKm } from './format';
import { buildJournalHtml, type JournalMoment } from './journalPdfHtml';
import { listEntries, listExpenses, listItinerary, listTripMedia, type LocalTrip } from './localDb';
import { isPhoto, resolveMediaUri } from './media';
import { stripRich } from './richText';
import { computeBalances, parseSplitWith, settleUp } from './split';
import { tripCoverUri } from './tripCover';
import { computeTripStats, formatSpend } from './tripStats';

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

/** The whole journey (moments with their photos, plan and money) as one PDF; opens the share sheet. */
export async function exportTripJournalPdf(trip: LocalTrip) {
  const [entries, media, expenses, plan, stats, coverUri] = await Promise.all([
    listEntries(trip.id),
    listTripMedia(trip.id),
    listExpenses(trip.id),
    listItinerary(trip.id),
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
    .map(e => ({
      when: new Date(e.recorded_at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
      place: e.place_name,
      text: e.body && e.body !== '📷' ? stripRich(e.body) : '',
      meta: [e.mood ?? '', e.weather ?? '', e.altitude_m != null ? `Altitude ~${Math.round(e.altitude_m).toLocaleString('en-IN')} m` : ''].filter(Boolean),
      photos: photosByEntry.get(e.id) ?? [],
    }))
    .filter(m => m.text || m.photos.length || m.place);

  const byCurrency = new Map<string, typeof expenses>();
  for (const e of expenses) byCurrency.set(e.currency, [...(byCurrency.get(e.currency) ?? []), e]);
  const settle = [...byCurrency.entries()].flatMap(([currency, list]) =>
    settleUp(computeBalances(list.map(e => ({ amount: e.amount, paidBy: e.paid_by, splitWith: parseSplitWith(e.split_with) })))).map(
      t => `${t.from} → ${t.to}: ${formatMoney(t.amount, currency)}`
    )
  );

  const html = buildJournalHtml({
    title: trip.title,
    subtitle: [trip.destination, formatDateRange(trip.starts_on, trip.ends_on)].filter(Boolean).join(' · '),
    stats: [
      `${stats.entryCount} moments`,
      stats.photoCount ? `${stats.photoCount} photos` : '',
      stats.distanceKm >= 0.1 ? `${formatKm(stats.distanceKm)} recorded` : '',
      stats.gainM ? `${stats.gainM.toLocaleString('en-IN')} m climbed` : '',
      formatSpend(stats.spendByCurrency) ? `${formatSpend(stats.spendByCurrency)} spent` : '',
    ].filter(Boolean),
    cover: coverUri ? await printable(coverUri) : null,
    moments,
    plan: plan.map(p => `Day ${p.day_index + 1}${p.start_time ? ` · ${p.start_time}` : ''} — ${p.title}${p.done ? ' ✓' : ''}`),
    expenses: expenses.map(e => `${e.category}${e.note ? ` (${e.note})` : ''}: ${formatMoney(e.amount, e.currency)}`),
    settle,
  });

  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${trip.title} journal`, UTI: 'com.adobe.pdf' });
  }
  return uri;
}
