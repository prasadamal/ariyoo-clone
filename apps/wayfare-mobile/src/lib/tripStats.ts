import { formatMoney } from './currencyMath';
import { isSpending } from './split';
import { formatKm } from './format';
import { elevationStats, trackDistanceKm } from './geo';
import { listEntries, listExpenses, listItinerary, listPacking, listTrackPoints, listTripMedia } from './localDb';
import { isAudio, isPhoto, isVideo } from './media';
import { isVerifiedPlace } from './fixTrust';
import { travelEvidence } from './evidence';
import { defaultListFor, packCounts } from './packingLists';
import { loadPackingLists, loadTripList } from './packingListsStore';

export type TripStats = {
  entryCount: number;
  photoCount: number;
  /** Video clips (kept on this phone only). */
  videoCount: number;
  voiceCount: number;
  distanceKm: number;
  gainM: number;
  maxAltitudeM: number | null;
  gpsPoints: number;
  spendByCurrency: Record<string, number>;
  packingDone: number;
  packingTotal: number;
  planDone: number;
  planTotal: number;
  topMood: string | null;
  lastEntryAt: string | null;
  /** Moments whose place came from a trustworthy reading where they happened. */
  verifiedPlaces: number;
  /** GPS saw this journey (at its destination when it's a listed one): see evidence.ts. */
  gpsVerified: boolean;
};

/** dates: the journey's start/end, used to pick its default packing list when none was chosen yet. */
export async function computeTripStats(tripId: string, dates?: { starts_on: string | null; ends_on: string | null; place_key?: string | null }): Promise<TripStats> {
  const [entries, expenses, packing, points, plan, media, lists, chosen] = await Promise.all([
    listEntries(tripId),
    listExpenses(tripId),
    listPacking(tripId),
    listTrackPoints(tripId),
    listItinerary(tripId),
    listTripMedia(tripId),
    loadPackingLists(),
    loadTripList(tripId),
  ]);
  // Packing is counted against the personal list the journey uses (a journey only stores what's ticked).
  const pack = packCounts(lists, chosen ?? defaultListFor(dates?.starts_on ?? null, dates?.ends_on ?? null), packing);
  const elev = elevationStats(points);
  const spendByCurrency: Record<string, number> = {};
  for (const e of expenses.filter(isSpending)) spendByCurrency[e.currency] = (spendByCurrency[e.currency] ?? 0) + e.amount;
  const moodCounts = new Map<string, number>();
  for (const e of entries) if (e.mood) moodCounts.set(e.mood, (moodCounts.get(e.mood) ?? 0) + 1);
  const topMood = [...moodCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    entryCount: entries.length,
    verifiedPlaces: entries.filter(isVerifiedPlace).length,
    gpsVerified: travelEvidence({ trips: [{ id: tripId, place_key: dates?.place_key ?? null, starts_on: dates?.starts_on ?? null, ends_on: dates?.ends_on ?? null }], entries, trackPointsByTrip: { [tripId]: points } }).trips.has(tripId),
    photoCount: media.filter(m => isPhoto(m.mime_type)).length,
    videoCount: media.filter(m => isVideo(m.mime_type)).length,
    voiceCount: media.filter(m => isAudio(m.mime_type)).length,
    distanceKm: trackDistanceKm(points),
    gainM: elev.gainM,
    maxAltitudeM: elev.maxM,
    gpsPoints: points.length,
    spendByCurrency,
    packingDone: pack.done,
    packingTotal: pack.total,
    planDone: plan.filter(p => p.done).length,
    planTotal: plan.length,
    topMood,
    lastEntryAt: entries.length ? entries[entries.length - 1].recorded_at : null,
  };
}

export function formatSpend(spendByCurrency: Record<string, number>) {
  const parts = Object.entries(spendByCurrency)
    .filter(([, v]) => v > 0)
    .map(([c, v]) => formatMoney(v, c, { compact: true }));
  return parts.join(' + ');
}

/**
 * The one-line summary on a journey tile. Packing only shows before and during the trip.
 * spendText: the spending already converted to the journey's currency (as on its cover), so the tile
 * and the cover agree after the journey's currency is changed; without it each currency is listed.
 */
export function buildTripSynopsis(title: string, stats: TripStats, done = false, spendText?: string) {
  const parts: string[] = [];
  if (stats.entryCount) parts.push(`${stats.entryCount} moment${stats.entryCount === 1 ? '' : 's'}`);
  if (stats.photoCount) parts.push(`${stats.photoCount} photo${stats.photoCount === 1 ? '' : 's'}`);
  if (stats.distanceKm >= 0.5) parts.push(`${formatKm(stats.distanceKm)} tracked`);
  const spend = spendText ?? formatSpend(stats.spendByCurrency);
  if (spend) parts.push(`${spend} spent`);
  if (stats.packingTotal && !done) parts.push(`${stats.packingDone}/${stats.packingTotal} packed`);
  if (!parts.length) return `Your ${title} journal is ready for its first moment.`;
  return parts.join(' · ');
}
