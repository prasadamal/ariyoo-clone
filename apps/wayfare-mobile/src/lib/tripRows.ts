import type { CoverPoint } from './coverLayout';
import { ratesNow } from './currency';
import { formatSpendLine, splitSpend, type MoneyAmount } from './currencyMath';
import type { LocalTrip } from './localDb';
import { tripCoverPictures } from './tripCover';
import { tripStatus } from './tripList';
import { buildTripSynopsis, computeTripStats } from './tripStats';

/** A journey ready for its tile: its one-line summary, money and cover. */
export type TripRow = LocalTrip & {
  synopsis: string;
  packingRatio: number;
  spentAmount: number;
  unconverted: MoneyAmount[];
  cover: string | null;
  /** The cover's pictures when it is a collage (2 to 5), else null. */
  covers: string[] | null;
  /** Where each of the cover's pictures sits in its frame. */
  coverPoints: CoverPoint[];
};

/** Stats, spend in the journey's currency and the cover picture, for the cards being shown. */
export async function prepareTripRows(list: LocalTrip[]): Promise<TripRow[]> {
  // The kept rates: the journeys never wait for the internet.
  const rates = await ratesNow();
  return Promise.all(
    list.map(async t => {
      const stats = await computeTripStats(t.id, t);
      const spend = splitSpend(stats.spendByCurrency, t.currency || 'INR', rates?.rates ?? null);
      const pictures = await tripCoverPictures(t).catch(() => null);
      return {
        ...t,
        synopsis: buildTripSynopsis(t.title, stats, tripStatus(t) === 'completed', formatSpendLine(spend.total, t.currency || 'INR', spend.pending)),
        packingRatio: stats.packingTotal ? stats.packingDone / stats.packingTotal : 0,
        spentAmount: spend.total,
        unconverted: spend.pending,
        cover: pictures?.uris[0] ?? null,
        covers: pictures && pictures.uris.length >= 2 ? pictures.uris : null,
        coverPoints: pictures?.points ?? [],
      };
    })
  );
}
