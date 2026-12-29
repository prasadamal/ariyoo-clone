import { EVERYDAY_TRIP_TYPE } from './everydayMemories';
import { uuid } from './id';
import { withJournalLock } from './journalGate';
import { getDb, removalDone, removingJournals, upsertTrip, type LocalTrip } from './localDb';

export { EVERYDAY_TRIP_TYPE, isEverydayTrip, journeysOnly } from './everydayMemories';

let creating: Promise<LocalTrip> | null = null;

async function everydayTrips() {
  const database = await getDb();
  return database.getAllAsync<LocalTrip>('SELECT * FROM trips WHERE trip_type = ? ORDER BY id ASC', [EVERYDAY_TRIP_TYPE]);
}

/** Whether these journals hold any page. A merged one stays, empty: nothing to do, so nothing to wait for. */
async function pagesIn(trips: LocalTrip[]) {
  if (!trips.length) return false;
  const database = await getDb();
  const ids = trips.map(t => t.id);
  return Boolean(await database.getFirstAsync(`SELECT id FROM entries WHERE trip_id IN (${ids.map(() => '?').join()}) LIMIT 1`, ids));
}

/**
 * The private journal for ordinary days, created the first time it is opened.
 *
 * Stored as a trip so it syncs, backs up and supports photos and voice notes exactly like a journey,
 * but every journey list, stat and matching query leaves it out. If two phones each created one
 * before syncing, the one with the lowest id wins on every phone and the other's entries move into it.
 */
export async function ensureEverydayTrip(): Promise<LocalTrip> {
  // Nearly always there already, so no turn to wait for: a running backup holds the journal while it
  // reads and writes, and the diary stayed empty behind it.
  const known = await everydayTrips();
  if (known.length && !removingJournals() && !(await pagesIn(known.slice(1)))) return known[0];
  // A double tap or two screens opening at once must not create two journals. While the journals are
  // being removed, the diary comes after that: a page written now would go with them.
  creating ??= removalDone().then(() => withJournalLock(async () => {
    const database = await getDb();
    const existing = await everydayTrips();
    if (existing.length) {
      const [keep, ...extra] = existing;
      for (const dup of extra) {
        await database.runAsync(
          "UPDATE entries SET trip_id = ?, sync_status = 'pending', updated_at = ? WHERE trip_id = ?",
          [keep.id, new Date().toISOString(), dup.id]
        );
      }
      return keep;
    }
    const trip: LocalTrip = {
      id: uuid(),
      title: 'Everyday journal',
      trip_type: EVERYDAY_TRIP_TYPE,
      destination: null,
      starts_on: null,
      ends_on: null,
      visibility: 'private',
      companions: null,
      status: 'active',
      notes: null,
      share_id: null,
      place_key: null,
      open_to_meet: 0,
      currency: 'INR',
      budget_total: null,
      dest_lat: null,
      dest_lng: null,
      sync_status: 'pending',
      updated_at: new Date().toISOString(),
    };
    await upsertTrip(trip);
    return trip;
  })).finally(() => {
    creating = null;
  });
  return creating;
}

/** The everyday journal if it exists yet, without creating it (for read-only home cards). */
export async function findEverydayTrip(): Promise<LocalTrip | null> {
  const database = await getDb();
  return database.getFirstAsync<LocalTrip>('SELECT * FROM trips WHERE trip_type = ? ORDER BY id ASC', [EVERYDAY_TRIP_TYPE]);
}
