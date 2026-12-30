import { withJournalLock } from './journalGate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSupabaseConfigured } from '../config';
import { ENTRY_MEDIA_BUCKET, uploadEntryMedia } from './media';
import { coverLayoutToRemote } from './coverLayout';
import { signedInSession, supabase } from './supabase';
import { mayReconcile, neverAnswered, shouldApplyRemote } from './syncRules';
import { createSyncFlight } from './syncState';
import { isStopPending, listPendingStops } from './storyStopQueue';
import { flushStoryStops } from './storyStops';
import { saveUnsavedCopy } from './unsavedChangesStore';
import { rememberCanAdd, type PartnerTripCard } from './tripPartners';
import { partnerRefusalLine, partnerTripRow } from './tripPartnersRules';
import {
  clearTombstone,
  discardPendingInTrip,
  pendingRowsInTrip,
  getDb,
  getRowMeta,
  insertTrackPoint,
  listPending,
  listTrips,
  listPendingTrackPoints,
  listTombstones,
  markSynced,
  moveMomentHere,
  moveMyPendingMoments,
  myMomentIdsIn,
  markTrackPointsSynced,
  removeSyncedRowsNotIn,
  removeSyncedTripsNotIn,
  setTripLink,
  setTripShare,
  syncedIdsNotIn,
  tombstone,
  tombstonedIds,
  upsertEntry,
  upsertEntryMedia,
  markEntryMediaUploaded,
  upsertExpense,
  upsertItineraryItem,
  upsertPackingItem,
  upsertTrip,
  type LocalEntry,
  type LocalEntryMedia,
  type LocalExpense,
  type LocalItineraryItem,
  type LocalPackingItem,
  type LocalTrip,
  type SyncedTable,
} from './localDb';

export type SyncResult = {
  pushed: Record<string, number>;
  pulled: Record<string, number>;
  removed: number;
  errors: string[];
  /** True when the local journal belongs to a different account (nothing was synced). */
  ownerConflict?: boolean;
  /** True when the server stopped answering: what is left goes with the next sync. */
  noAnswer?: boolean;
};

const OWNER_KEY = 'wayfare_local_owner_v1';
const TRACK_CURSOR_KEY = 'wayfare_track_pull_cursor_v1';
const PAGE = 1000;
const PUSH_CHUNK = 100;
const TRACK_BATCH = 300;

export async function getLocalOwner() {
  return AsyncStorage.getItem(OWNER_KEY);
}

export async function setLocalOwner(userId: string | null) {
  if (userId) await AsyncStorage.setItem(OWNER_KEY, userId);
  else await AsyncStorage.removeItem(OWNER_KEY);
  await AsyncStorage.removeItem(TRACK_CURSOR_KEY);
}

/**
 * Forgets how far routes were downloaded. Called when the journals on this phone are removed: with
 * backup on, the next sync brings the journeys back, and their routes must come back with them
 * (before, the old position was kept, so they returned without their route maps).
 */
export async function resetTrackCursor() {
  await AsyncStorage.removeItem(TRACK_CURSOR_KEY);
}

export { shouldApplyRemote };

// --- row mappers -------------------------------------------------------------

const tripToRemote = (t: LocalTrip, userId: string) => ({
  id: t.id,
  user_id: userId,
  title: t.title,
  trip_type: t.trip_type,
  destination: t.destination,
  starts_on: t.starts_on || null,
  ends_on: t.ends_on || null,
  companions: t.companions,
  status: t.status,
  notes: t.notes,
  place_key: t.place_key,
  open_to_meet: t.open_to_meet === 1,
  currency: t.currency || 'INR',
  budget_total: t.budget_total,
  dest_lat: t.dest_lat,
  dest_lng: t.dest_lng,
  updated_at: t.updated_at,
  // Only when the link was turned on or off here. Sent with every edit, an older copy from another
  // phone opened a link again that had been stopped (a new journey starts private in the cloud).
  ...(t.share_changed ? { visibility: t.visibility, share_id: t.share_id } : {}),
  // Only once the cover was set on a phone, so this never clears one set elsewhere.
  ...(t.cover_layout ? { cover_layout: coverLayoutToRemote(t.cover_layout) } : {}),
});

const tripFromRemote = (r: Record<string, any>): LocalTrip => ({
  id: r.id,
  title: r.title,
  trip_type: r.trip_type,
  destination: r.destination,
  starts_on: r.starts_on,
  ends_on: r.ends_on,
  visibility: r.visibility,
  companions: r.companions,
  status: r.status,
  notes: r.notes,
  share_id: r.share_id ?? null,
  place_key: r.place_key ?? null,
  open_to_meet: r.open_to_meet ? 1 : 0,
  currency: r.currency ?? 'INR',
  budget_total: r.budget_total == null ? null : Number(r.budget_total),
  dest_lat: r.dest_lat ?? null,
  dest_lng: r.dest_lng ?? null,
  sync_status: 'synced',
  updated_at: r.updated_at,
  cover_layout: r.cover_layout ? JSON.stringify(r.cover_layout) : null,
});

const entryToRemote = (e: LocalEntry, userId: string) => ({
  id: e.id,
  trip_id: e.trip_id,
  user_id: userId,
  recorded_at: e.recorded_at,
  body: e.body,
  mood: e.mood,
  place_name: e.place_name,
  weather: e.weather,
  latitude: e.latitude,
  longitude: e.longitude,
  altitude_m: e.altitude_m,
  region: e.region ?? null,
  country_code: e.country_code ?? null,
  updated_at: e.updated_at,
});

/** Rows by other people in a shared journey remember who wrote them; yours stay null. */
const authorOf = (r: Record<string, any>, userId: string) => (r.user_id && r.user_id !== userId ? (r.user_id as string) : null);

const entryFromRemote = (r: Record<string, any>, userId: string): LocalEntry => ({
  id: r.id,
  author_id: authorOf(r, userId),
  trip_id: r.trip_id,
  recorded_at: r.recorded_at,
  body: r.body,
  mood: r.mood,
  place_name: r.place_name,
  weather: r.weather,
  latitude: r.latitude ?? null,
  longitude: r.longitude ?? null,
  altitude_m: r.altitude_m ?? null,
  region: r.region ?? null,
  country_code: r.country_code ?? null,
  sync_status: 'synced',
  updated_at: r.updated_at,
});

const expenseToRemote = (e: LocalExpense, userId: string) => {
  let split: string[] = [];
  try {
    const parsed = JSON.parse(e.split_with || '[]');
    if (Array.isArray(parsed)) split = parsed.map(String);
  } catch {
    split = [];
  }
  return {
    id: e.id,
    trip_id: e.trip_id,
    user_id: userId,
    category: e.category,
    amount: e.amount,
    currency: e.currency,
    note: e.note,
    spent_on: e.spent_on,
    paid_by: e.paid_by,
    split_with: split,
    entry_id: e.entry_id ?? null,
    updated_at: e.updated_at,
  };
};

const expenseFromRemote = (r: Record<string, any>, userId: string): LocalExpense => ({
  id: r.id,
  author_id: authorOf(r, userId),
  trip_id: r.trip_id,
  category: r.category,
  amount: Number(r.amount),
  currency: r.currency,
  note: r.note,
  spent_on: r.spent_on,
  paid_by: r.paid_by ?? null,
  split_with: JSON.stringify(Array.isArray(r.split_with) ? r.split_with : []),
  entry_id: r.entry_id ?? null,
  sync_status: 'synced',
  updated_at: r.updated_at ?? r.created_at,
});

const packingToRemote = (p: LocalPackingItem, userId: string) => ({
  id: p.id,
  trip_id: p.trip_id,
  user_id: userId,
  label: p.label,
  packed: p.packed === 1,
  sort_order: p.sort_order,
  updated_at: p.updated_at,
});

const packingFromRemote = (r: Record<string, any>): LocalPackingItem => ({
  id: r.id,
  trip_id: r.trip_id,
  label: r.label,
  packed: r.packed ? 1 : 0,
  sort_order: r.sort_order,
  sync_status: 'synced',
  updated_at: r.updated_at ?? r.created_at,
});

const itineraryToRemote = (i: LocalItineraryItem, userId: string) => ({
  id: i.id,
  trip_id: i.trip_id,
  user_id: userId,
  day_index: i.day_index,
  title: i.title,
  notes: i.notes,
  start_time: i.start_time,
  place_name: i.place_name,
  done: i.done === 1,
  sort_order: i.sort_order,
  updated_at: i.updated_at,
});

const itineraryFromRemote = (r: Record<string, any>, userId: string): LocalItineraryItem => ({
  id: r.id,
  author_id: authorOf(r, userId),
  trip_id: r.trip_id,
  day_index: r.day_index,
  title: r.title,
  notes: r.notes,
  start_time: r.start_time,
  place_name: r.place_name,
  done: r.done ? 1 : 0,
  sort_order: r.sort_order,
  sync_status: 'synced',
  updated_at: r.updated_at,
});

/** The connection is gone: the rest of this sync is skipped and waits for the next one. */
class NoAnswer extends Error {}

function stopIfNoAnswer(error: unknown) {
  const e = error as { message?: string; code?: string | null } | null;
  if (neverAnswered(e)) throw new NoAnswer(e?.message);
}

// --- generic push / pull -------------------------------------------------------

type RowWithMeta = { id: string; updated_at: string; trip_id?: string | null; entry_id?: string | null };

/**
 * Whether a refused row only has to wait: the journey or moment it belongs to still waits on the
 * phone itself (written while this sync was already under way), so the cloud doesn't have it yet.
 * The next sync sends that first. One that was refused itself has its own message.
 */
async function waitsForParent(row: { trip_id?: string | null; entry_id?: string | null }) {
  const trip = row.trip_id ? await getRowMeta('trips', row.trip_id) : null;
  const entry = row.entry_id ? await getRowMeta('entries', row.entry_id) : null;
  return trip?.sync_status === 'pending' || entry?.sync_status === 'pending';
}

/** Who a local row belongs to, when it isn't you: a shared journey's owner, or a moment's author. */
const foreignOwner = (table: SyncedTable, row: Record<string, any>): string | null =>
  (table === 'trips' ? row.owner_id : row.author_id) ?? null;

/**
 * Rows with the same fields together, at most PUSH_CHUNK at a time. In one request, a field that only
 * some of the rows have is saved as empty for the others: a journey sent without a cover next to one
 * with a cover lost the cover it had in the cloud.
 */
function inBatches<T>(rows: T[], toRemote: (row: T) => Record<string, unknown>) {
  const alike = new Map<string, { row: T; remote: Record<string, unknown> }[]>();
  for (const row of rows) {
    const remote = toRemote(row);
    const fields = Object.keys(remote).sort().join();
    alike.set(fields, [...(alike.get(fields) ?? []), { row, remote }]);
  }
  return [...alike.values()].flatMap(same => {
    const batches: typeof same[] = [];
    for (let i = 0; i < same.length; i += PUSH_CHUNK) batches.push(same.slice(i, i + PUSH_CHUNK));
    return batches;
  });
}

async function pushTable<T extends RowWithMeta>(
  table: Exclude<SyncedTable, 'entry_media'>,
  toRemote: (row: T, userId: string) => Record<string, unknown>,
  userId: string,
  result: SyncResult,
  key: string,
  /** What to say when the cloud refuses this row, in words for people; null: the technical line. */
  refused: (row: T, message: string) => string | null = () => null
) {
  const all = await listPending<T>(table);
  const pending = all.filter(r => !foreignOwner(table, r as Record<string, any>));
  // An admin's edits to someone else's row (or journey): update it in place, never re-own it.
  for (const row of all.filter(r => foreignOwner(table, r as Record<string, any>))) {
    const { user_id: _owner, ...patch } = toRemote(row, userId);
    const { data, error } = await supabase!.from(table).update(patch).eq('id', row.id).select('id');
    stopIfNoAnswer(error);
    if (error || !data?.length) {
      result.errors.push(`${key} ${row.id.slice(0, 8)}: ${error?.message ?? 'only admins can change this'}`);
      continue;
    }
    await markSynced(table, row.id, row.updated_at);
    result.pushed[key]++;
  }
  for (const batch of inBatches(pending, r => toRemote(r, userId))) {
    const { error } = await supabase!.from(table).upsert(batch.map(b => b.remote));
    if (!error) {
      for (const { row } of batch) await markSynced(table, row.id, row.updated_at);
      result.pushed[key] += batch.length;
      continue;
    }
    stopIfNoAnswer(error);
    // Isolate the bad row(s) so one invalid record cannot block the rest.
    for (const { row, remote } of batch) {
      const single = await supabase!.from(table).upsert(remote);
      stopIfNoAnswer(single.error);
      if (single.error) {
        if (!(await waitsForParent(row))) result.errors.push(refused(row, single.error.message) ?? `${key} ${row.id.slice(0, 8)}: ${single.error.message}`);
        continue;
      }
      await markSynced(table, row.id, row.updated_at);
      result.pushed[key]++;
    }
  }
}

/** In a journey you're a Trip Partner in: what the cloud's refusal of a moment or photo means, in plain words. */
async function partnerRefusals() {
  const titles = new Map((await listTrips()).filter(t => t.my_role === 'partner').map(t => [t.id, t.title]));
  return (tripId: string, message: string) => (titles.has(tripId) ? partnerRefusalLine(titles.get(tripId)!, message) : null);
}

async function fetchAll(table: string, select: string, userId: string) {
  const rows: Record<string, any>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!
      .from(table)
      .select(select)
      .eq('user_id', userId)
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    stopIfNoAnswer(error);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as unknown as Record<string, any>[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** Rows whose `column` is one of `ids` (chunked), optionally leaving out a user's own rows. */
async function fetchIn(table: string, column: string, ids: string[], excludeUser?: string) {
  const rows: Record<string, any>[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    for (let from = 0; ; from += PAGE) {
      let query = supabase!.from(table).select('*').in(column, chunk);
      if (excludeUser) query = query.neq('user_id', excludeUser);
      const { data, error } = await query.order('id', { ascending: true }).range(from, from + PAGE - 1);
      stopIfNoAnswer(error);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...((data ?? []) as Record<string, any>[]));
      if (!data || data.length < PAGE) break;
    }
  }
  return rows;
}

/**
 * Takes off this phone what the cloud no longer has (deleted on another phone); `keep` is what its lists
 * had. The cloud is asked about exactly the missing rows once more first: whatever was wrong with a
 * list (once it was an old one, see cloudFetch.ts), a moment that is still in the cloud stays.
 */
async function removeGone(table: SyncedTable, keep: Set<string>, userId: string, result: SyncResult) {
  const missing = await syncedIdsNotIn(table, keep);
  if (!missing.length) return;
  try {
    for (const r of await fetchIn(table, 'id', missing)) keep.add(r.id);
  } catch (e) {
    if (e instanceof NoAnswer) throw e;
    result.errors.push((e as Error).message);
    return;
  }
  // Only if this account is still signed in now: a session that ended during the reads gets empty lists
  // back, which would remove everything.
  if (!(await sessionVerified(userId))) return;
  result.removed += table === 'trips' ? await removeSyncedTripsNotIn(keep) : await removeSyncedRowsNotIn(table, keep);
}

// --- crew (shared journeys) -------------------------------------------------------

type Share = {
  trip_id: string;
  role: 'owner' | 'admin' | 'member' | 'partner';
  owner_id: string;
  owner_username: string | null;
  owner_name: string | null;
  people: number;
};

const shareFields = (s: Share) => ({
  ownerId: s.role === 'owner' ? null : s.owner_id,
  ownerName: s.role === 'owner' ? null : s.owner_name || (s.owner_username ? `@${s.owner_username}` : null),
  role: s.role,
  crewCount: s.people,
});

/** Journeys with crew: shared with me, and mine I shared. Null when unknown (offline, or crew not set up yet). */
async function fetchShares(result: SyncResult): Promise<Share[] | null> {
  const { data, error } = await supabase!.rpc('my_trip_shares');
  stopIfNoAnswer(error);
  if (error) {
    // Before the crew update reaches the server the function doesn't exist: carry on as before.
    if (error.code !== 'PGRST202' && error.code !== '42883') result.errors.push(`crew: ${error.message}`);
    return null;
  }
  return (data ?? []) as Share[];
}

/** My journeys that nobody else is in now, but that hold moments of Trip Partners who left: they are fetched too. */
async function fetchLeftMomentTrips(): Promise<string[]> {
  const { data, error } = await supabase!.rpc('my_trips_with_left_moments');
  stopIfNoAnswer(error);
  return error ? [] : ((data ?? []) as string[]);
}

async function applyShares(shares: Share[]) {
  const byTrip = new Map(shares.map(s => [s.trip_id, s]));
  for (const t of await listTrips()) {
    const share = byTrip.get(t.id);
    if (share) await setTripShare(t.id, shareFields(share));
    else if (!t.owner_id && (t.crew_count ?? 0) > 0) await setTripShare(t.id, { ownerId: null, ownerName: null, role: 'owner', crewCount: 0 });
    if (share?.role === 'member') {
      // A viewer's changes would be refused by the server. Keep a copy of the words first, so a
      // demoted editor's offline work isn't lost silently (the trip page offers "Copy my words").
      await saveUnsavedCopy(t.id, await pendingRowsInTrip(t.id)).catch(() => undefined);
      await discardPendingInTrip(t.id);
    }
  }
}

async function pullTable<T>(
  table: Exclude<SyncedTable, 'trips' | 'entry_media'>,
  fromRemote: (r: Record<string, any>, userId: string) => T,
  write: (row: T) => Promise<void>,
  userId: string,
  result: SyncResult,
  key: string,
  /** Journeys with crew: other people's rows in them are pulled too. */
  sharedTripIds: string[] = [],
  /** This sync proved the account can read its own rows, so an empty result really means "none left". */
  accessVerified = false,
  /** False when the shared journeys weren't known, so other people's rows are missing from the list. */
  complete = true
) {
  let rows: Record<string, any>[];
  try {
    rows = await fetchAll(table, '*', userId);
    if (sharedTripIds.length) rows.push(...(await fetchIn(table, 'trip_id', sharedTripIds, userId)));
  } catch (e) {
    if (e instanceof NoAnswer) throw e;
    result.errors.push((e as Error).message);
    return;
  }
  const deleted = await tombstonedIds(table);
  for (const r of rows) {
    if (deleted.has(r.id)) continue;
    const local = await getRowMeta(table, r.id);
    if (!shouldApplyRemote(local, r.updated_at ?? r.created_at)) continue;
    await write(fromRemote(r, userId));
    result.pulled[key]++;
  }
  // An empty set is trusted only once access is proven (see mayReconcile).
  if (mayReconcile(rows.length, accessVerified, complete)) {
    await removeGone(table, new Set(rows.map(r => r.id as string)), userId, result);
  }
}

// --- deletes ---------------------------------------------------------------------

async function pushDeletes(userId: string, result: SyncResult) {
  const tombstones = await listTombstones();
  // A deleted journey's trip link and its public picture go first: only its owner can take them
  // away, and only while the cloud still has the journey.
  if (tombstones.some(t => t.table_name === 'trips')) await flushStoryStops(userId);
  const stops = await listPendingStops(AsyncStorage);
  const storagePaths: { table: SyncedTable; id: string; path: string }[] = [];
  for (const t of tombstones) {
    // Not off yet (the server refused, or stopped answering): the journey waits for the next backup,
    // or its public picture would stay for good.
    if (t.table_name === 'trips' && isStopPending(stops, t.id)) continue;
    if (t.storage_path) storagePaths.push({ table: t.table_name, id: t.id, path: t.storage_path });
    const { error } = await supabase!.from(t.table_name).delete().eq('id', t.id);
    stopIfNoAnswer(error);
    if (error) {
      result.errors.push(`delete ${t.table_name}: ${error.message}`);
      continue;
    }
    if (!t.storage_path) await clearTombstone(t.table_name, t.id);
    result.pushed.deletes++;
  }
  // A long journey's files go in parts: one request for all of them can be too big.
  for (let i = 0; i < storagePaths.length; i += PUSH_CHUNK) {
    const part = storagePaths.slice(i, i + PUSH_CHUNK);
    const { error } = await supabase!.storage.from(ENTRY_MEDIA_BUCKET).remove(part.map(s => s.path));
    stopIfNoAnswer(error);
    if (error) {
      result.errors.push(`delete media files: ${error.message}`);
      return;
    }
    for (const s of part) await clearTombstone(s.table, s.id);
  }
}

// --- track points ------------------------------------------------------------------

async function pushTrackPoints(userId: string, result: SyncResult) {
  const toRemote = (p: Awaited<ReturnType<typeof listPendingTrackPoints>>[number]) => ({
    id: p.id,
    trip_id: p.trip_id,
    user_id: userId,
    recorded_at: p.recorded_at,
    latitude: p.latitude,
    longitude: p.longitude,
    altitude_m: p.altitude_m,
    accuracy_m: p.accuracy_m,
  });
  // A journey the cloud refuses points for (it isn't uploaded, or you're no longer its admin) is
  // skipped for this sync, so it can't hold back every other journey's route.
  const skipped: string[] = [];
  let batch = await listPendingTrackPoints(TRACK_BATCH);
  while (batch.length) {
    const { error } = await supabase!.from('track_points').upsert(batch.map(toRemote));
    if (!error) {
      await markTrackPointsSynced(batch.map(b => b.id));
      result.pushed.track_points += batch.length;
    } else {
      stopIfNoAnswer(error);
      // The batch mixes journeys: try each journey's points on their own.
      for (const tripId of [...new Set(batch.map(b => b.trip_id))]) {
        const mine = batch.filter(b => b.trip_id === tripId);
        const one = await supabase!.from('track_points').upsert(mine.map(toRemote));
        stopIfNoAnswer(one.error);
        if (one.error) {
          if (!(await waitsForParent({ trip_id: tripId }))) result.errors.push(`track points ${tripId.slice(0, 8)}: ${one.error.message}`);
          skipped.push(tripId);
          continue;
        }
        await markTrackPointsSynced(mine.map(b => b.id));
        result.pushed.track_points += mine.length;
      }
    }
    batch = await listPendingTrackPoints(TRACK_BATCH, skipped);
  }
}

type TrackCursor = { at: string; id: string };

const START_CURSOR: TrackCursor = { at: '1970-01-01T00:00:00+00:00', id: '00000000-0000-0000-0000-000000000000' };

async function readTrackCursor(): Promise<TrackCursor> {
  try {
    const raw = await AsyncStorage.getItem(TRACK_CURSOR_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.at && parsed?.id ? parsed : START_CURSOR;
  } catch {
    return START_CURSOR;
  }
}

/**
 * Incremental: only points the cloud received since the last pull (other devices).
 * Keyset on (created_at, id) — a batch upsert gives hundreds of rows the same created_at,
 * so a timestamp-only cursor would skip rows at a page boundary.
 */
async function pullTrackPoints(userId: string, result: SyncResult) {
  let cursor = await readTrackCursor();
  for (;;) {
    const { data, error } = await supabase!
      .from('track_points')
      .select('id, trip_id, recorded_at, latitude, longitude, altitude_m, accuracy_m, created_at')
      .eq('user_id', userId)
      .or(`created_at.gt."${cursor.at}",and(created_at.eq."${cursor.at}",id.gt.${cursor.id})`)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(PAGE);
    stopIfNoAnswer(error);
    if (error) {
      result.errors.push(`track points: ${error.message}`);
      return;
    }
    const rows = data ?? [];
    for (const r of rows) {
      await insertTrackPoint(
        {
          id: r.id,
          trip_id: r.trip_id,
          recorded_at: r.recorded_at,
          latitude: r.latitude,
          longitude: r.longitude,
          altitude_m: r.altitude_m,
          accuracy_m: r.accuracy_m,
        },
        'synced'
      );
      result.pulled.track_points++;
    }
    if (rows.length) {
      const last = rows[rows.length - 1];
      cursor = { at: last.created_at as string, id: last.id as string };
      await AsyncStorage.setItem(TRACK_CURSOR_KEY, JSON.stringify(cursor));
    }
    if (rows.length < PAGE) return;
  }
}

// --- media ------------------------------------------------------------------------

/**
 * A photo deleted on the phone while it went up: out of the cloud again. It is noted as a deletion
 * first, so the next backup does it when the connection is gone just now.
 */
async function dropUploadedMedia(id: string, storagePath: string) {
  await tombstone('entry_media', id, storagePath);
  try {
    const row = await supabase!.from('entry_media').delete().eq('id', id);
    if (row.error) return;
    const file = await supabase!.storage.from(ENTRY_MEDIA_BUCKET).remove([storagePath]);
    if (!file.error) await clearTombstone('entry_media', id);
  } catch {
    // With the next backup.
  }
}

/** One photo or voice note: its file, then its row. */
async function sendMedia(userId: string, media: LocalEntryMedia): Promise<'sent' | 'gone' | 'stop'> {
  if (stopped) return 'stop';
  const { data, error: sessionError } = await supabase!.auth.getSession();
  if (data.session?.user.id !== userId) {
    stopIfNoAnswer(sessionError);
    return 'stop'; // signed out since the last photo
  }
  // Deleted on the phone, or the journals were removed from it, since the list was made.
  if (!(await getRowMeta('entry_media', media.id))) return 'gone';
  const storagePath =
    media.storage_path ??
    (await uploadEntryMedia({
      userId,
      tripId: media.trip_id,
      mediaId: media.id,
      localUri: media.local_uri,
      mimeType: media.mime_type,
    }));
  const { error } = await supabase!.from('entry_media').upsert({
    id: media.id,
    trip_id: media.trip_id,
    entry_id: media.entry_id,
    user_id: userId,
    storage_path: storagePath,
    mime_type: media.mime_type ?? 'image/jpeg',
    updated_at: media.updated_at,
  });
  // After a refusal the uploaded path is kept too, so the next attempt only retries the row.
  if (!(await markEntryMediaUploaded(media.id, storagePath, !error, media.updated_at))) {
    // Deleted on the phone while it uploaded: take it out of the cloud too.
    await dropUploadedMedia(media.id, storagePath);
    return 'gone';
  }
  if (error) throw new Error(error.message);
  return 'sent';
}

/**
 * Photos and voice notes, each in its own turn. In one long turn, everything else that needs the
 * journal (a trip link, saving a journey, signing out) waited for the last photo, which takes
 * minutes when many go up over a slow connection.
 */
async function pushEntryMedia(userId: string, result: SyncResult) {
  const pending = await listPending<LocalEntryMedia>('entry_media');
  const refusedByTrip = await partnerRefusals();
  // Two files in a row without an answer means the connection is gone. One alone may be that file's
  // own trouble, and must not hold up the ones after it.
  let unanswered = 0;
  for (const media of pending) {
    if (!media.local_uri || media.author_id) continue;
    try {
      const outcome = await withJournalLock(() => sendMedia(userId, media));
      if (outcome === 'stop') return;
      if (outcome === 'sent') result.pushed.media++;
      unanswered = 0;
    } catch (e) {
      if (!neverAnswered(e as { message?: string })) unanswered = 0;
      else if (++unanswered >= 2) stopIfNoAnswer(e);
      // Nothing to report when it was deleted meanwhile, or when its moment has to go up first.
      if (!(await getRowMeta('entry_media', media.id)) || (await waitsForParent(media))) continue;
      const message = e instanceof Error ? e.message : String(e);
      result.errors.push(refusedByTrip(media.trip_id, message) ?? `media ${media.id.slice(0, 8)}: ${message}`);
    }
  }
}

async function pullEntryMedia(userId: string, result: SyncResult, sharedTripIds: string[] = [], accessVerified = false, complete = true) {
  let rows: Record<string, any>[];
  try {
    rows = await fetchAll('entry_media', '*', userId);
    if (sharedTripIds.length) rows.push(...(await fetchIn('entry_media', 'trip_id', sharedTripIds, userId)));
  } catch (e) {
    if (e instanceof NoAnswer) throw e;
    result.errors.push((e as Error).message);
    return;
  }
  const deleted = await tombstonedIds('entry_media');
  const db = await getDb();
  for (const row of rows) {
    if (deleted.has(row.id)) continue;
    const local = await db.getFirstAsync<{ id: string }>('SELECT id FROM entry_media WHERE id = ?', [row.id]);
    if (local) continue;
    await upsertEntryMedia({
      id: row.id,
      trip_id: row.trip_id,
      entry_id: row.entry_id,
      local_uri: '',
      storage_path: row.storage_path,
      mime_type: row.mime_type,
      author_id: authorOf(row, userId),
      sync_status: 'synced',
      updated_at: row.updated_at ?? row.created_at,
    });
    result.pulled.media++;
  }
  if (mayReconcile(rows.length, accessVerified, complete)) await removeGone('entry_media', new Set(rows.map(r => r.id as string)), userId, result);
}

/** True only when the auth server confirms this session's token belongs to this account right now. */
async function sessionVerified(userId: string) {
  const { data, error } = await supabase!.auth.getUser().catch((e: Error) => ({ data: { user: null }, error: e }));
  stopIfNoAnswer(error);
  return !error && data.user?.id === userId;
}

// --- orchestration --------------------------------------------------------------------

let stopped = false;

/**
 * Holds the backup off while the account is being deleted: a photo that went up in between would
 * stay in the cloud after everything else is gone. One already on its way arrives first, so it is
 * deleted with the rest.
 */
export async function withBackupStopped<T>(work: () => Promise<T>): Promise<T> {
  stopped = true;
  try {
    await withJournalLock(async () => undefined);
    return await work();
  } finally {
    stopped = false;
  }
}

const emptyResult = (): SyncResult => ({
  pushed: { trips: 0, entries: 0, expenses: 0, packing: 0, itinerary: 0, track_points: 0, media: 0, deletes: 0 },
  pulled: { trips: 0, entries: 0, expenses: 0, packing: 0, itinerary: 0, track_points: 0, media: 0 },
  removed: 0,
  errors: [],
});

const flight = createSyncFlight(runSync);
let latest: Promise<unknown> = Promise.resolve();

/** Push local changes (deletes first), pull cloud changes, then upload media. Single-flight. */
export function syncAll(userId: string): Promise<SyncResult> {
  const running = flight(userId);
  latest = running.catch(() => undefined);
  return running;
}

/** Resolves once the backup that is running now, if any, has finished: its photos too. */
export const backupFinished = (): Promise<unknown> => latest;

async function runSync(userId: string): Promise<SyncResult> {
  const result = emptyResult();
  try {
    if (await withJournalLock(() => syncRows(userId, result))) await pushEntryMedia(userId, result);
  } catch (e) {
    if (!(e instanceof NoAnswer)) throw e;
    result.noAnswer = true;
    result.errors.push(e.message);
  }
  return result;
}

/**
 * A backup of everything but the files, now: a journey you have just joined is on this phone without
 * waiting for your own photos, which can take minutes the first time. False when it couldn't run.
 */
export async function syncWordsNow(userId: string): Promise<boolean> {
  try {
    return await withJournalLock(() => syncRows(userId, emptyResult()));
  } catch (e) {
    if (e instanceof NoAnswer) return false;
    throw e;
  }
}

/** Everything but the files, in one turn. False when this account can't back up now (the reason is in the result). */
async function syncRows(userId: string, result: SyncResult): Promise<boolean> {
  if (stopped) {
    result.errors.push('Backup waits while the account is being deleted');
    return false;
  }
  if (!isSupabaseConfigured || !supabase) {
    result.errors.push('Cloud sync is not configured');
    return false;
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionData.session?.user.id !== userId) {
    // Offline with an old token isn't "signed out": it renews by itself once there is signal.
    stopIfNoAnswer(sessionError);
    result.errors.push('Sign in again to sync');
    return false;
  }

  const owner = await getLocalOwner();
  if (owner && owner !== userId) {
    result.ownerConflict = true;
    result.errors.push('This device holds journals from another account');
    return false;
  }
  if (!owner) await setLocalOwner(userId);

  await replicate(userId, result);
  return true;
}

async function replicate(userId: string, result: SyncResult) {
  if (!supabase) return;
  // Roles first: a member's unsent changes in a shared journey can't be saved, so they're dropped.
  const shares = await fetchShares(result);
  if (shares) await applyShares(shares);
  const shareByTrip = new Map((shares ?? []).map(s => [s.trip_id, s]));
  const sharedTripIds = [...(shares ?? []).map(s => s.trip_id), ...(await fetchLeftMomentTrips())];
  // Crew unknown this time (the lookup failed): never remove local rows on the strength of an
  // incomplete list of shared journeys. Reconciliation waits for a sync that knows the crew.
  const crewKnown = shares !== null;

  await pushDeletes(userId, result);
  await pushTable<LocalTrip>('trips', tripToRemote, userId, result, 'trips');
  const refusedByTrip = await partnerRefusals();
  await pushTable<LocalEntry>('entries', entryToRemote, userId, result, 'entries', (row, message) => refusedByTrip(row.trip_id, message));
  await pushTable<LocalExpense>('expenses', expenseToRemote, userId, result, 'expenses');
  await pushTable<LocalPackingItem>('packing_items', packingToRemote, userId, result, 'packing');
  await pushTable<LocalItineraryItem>('itinerary_items', itineraryToRemote, userId, result, 'itinerary');
  await pushTrackPoints(userId, result);

  // Proof that the reads below run as this account (not an expired or anonymous session).
  const accessVerified = await sessionVerified(userId);

  // Trips first: their children depend on them locally.
  try {
    const ownTrips = await fetchAll('trips', '*', userId);
    const joinedIds = (shares ?? []).filter(s => s.role !== 'owner' && s.role !== 'partner').map(s => s.trip_id);
    const joinedTrips: Record<string, any>[] = joinedIds.length ? await fetchIn('trips', 'id', joinedIds) : [];
    // Trip Partners can't read the journey row (it holds the owner's notes and budget): its title, dates
    // and place come from partner_trip_cards instead, with whether adding is open.
    if ((shares ?? []).some(s => s.role === 'partner')) {
      const { data, error } = await supabase.rpc('partner_trip_cards');
      stopIfNoAnswer(error);
      if (error) throw new Error(`partners: ${error.message}`);
      const cards = (data ?? []) as PartnerTripCard[];
      await rememberCanAdd(cards);
      joinedTrips.push(...cards.map(partnerTripRow));
    }
    const deleted = await tombstonedIds('trips');
    for (const r of [...ownTrips, ...joinedTrips]) {
      if (deleted.has(r.id)) continue;
      const local = await getRowMeta('trips', r.id);
      if (shouldApplyRemote(local, r.updated_at)) {
        await upsertTrip(tripFromRemote(r));
        result.pulled.trips++;
      } else await setTripLink(r.id, r.visibility, r.share_id ?? null);
      const share = shareByTrip.get(r.id);
      if (share) await setTripShare(r.id, shareFields(share));
    }
    const keep = new Set([...ownTrips, ...joinedTrips].map(r => r.id as string));
    // Crew unknown this time: keep shared journeys rather than drop them.
    if (!shares) for (const t of await listTrips()) if (t.owner_id) keep.add(t.id);
    if (mayReconcile(ownTrips.length + joinedTrips.length, accessVerified)) {
      // A journey I was a Trip Partner in is gone (I left, was removed, or it was deleted). What the cloud
      // moved to my own journal goes there on this phone too, with the clips that are only here; then what
      // never uploaded, so nothing I wrote is lost with it.
      if (shares) {
        for (const t of await listTrips()) {
          if (t.my_role !== 'partner' || keep.has(t.id)) continue;
          for (const r of await fetchIn('entries', 'id', await myMomentIdsIn(t.id))) if (r.trip_id !== t.id) await moveMomentHere(r.id, r.trip_id);
          await moveMyPendingMoments(t.id);
        }
      }
      await removeGone('trips', keep, userId, result);
    }
  } catch (e) {
    if (e instanceof NoAnswer) throw e;
    result.errors.push((e as Error).message);
  }
  const writeEntry = async (row: LocalEntry) => {
    await upsertEntry(row);
    // Its photos and clips on this phone follow a moment that is in another journey now.
    await moveMomentHere(row.id, row.trip_id);
  };
  await pullTable('entries', entryFromRemote, writeEntry, userId, result, 'entries', sharedTripIds, accessVerified, crewKnown);
  await pullTable('expenses', expenseFromRemote, upsertExpense, userId, result, 'expenses', sharedTripIds, accessVerified, crewKnown);
  await pullTable('packing_items', packingFromRemote, upsertPackingItem, userId, result, 'packing', [], accessVerified);
  await pullTable('itinerary_items', itineraryFromRemote, upsertItineraryItem, userId, result, 'itinerary', sharedTripIds, accessVerified, crewKnown);
  await pullTrackPoints(userId, result);
  await pullEntryMedia(userId, result, sharedTripIds, accessVerified, crewKnown);

  // Server-verified stats (distance / altitude / tier) — best effort. Also after routes come down
  // (a new phone), so the tier matches the routes you can see.
  if (result.pushed.track_points > 0 || result.pushed.trips > 0 || result.pulled.track_points > 0) {
    await supabase.rpc('refresh_my_stats').then(
      () => undefined,
      () => undefined
    );
  }
}

/** Push a single trip right away (e.g. before matching travellers or linking a post). */
export function pushTripNow(userId: string, tripId: string) {
  return withJournalLock(() => pushTripLocked(userId, tripId));
}

/**
 * Sends a journey and every moment right away, deletions first: a trip link reads them from the
 * cloud. It doesn't join a backup that is running, because that one may already be past them.
 */
export function pushWordsNow(userId: string, tripId: string) {
  return withJournalLock(async () => {
    await pushTripLocked(userId, tripId);
    const result = emptyResult(); // what is refused here is reported by the next backup
    await pushDeletes(userId, result);
    await pushTable<LocalTrip>('trips', tripToRemote, userId, result, 'trips');
    await pushTable<LocalEntry>('entries', entryToRemote, userId, result, 'entries');
  });
}

async function pushTripLocked(userId: string, tripId: string) {
  if (!supabase) throw new Error('Cloud sync is not configured');
  if ((await signedInSession('Sign in again to sync')).user.id !== userId) throw new Error('Sign in again to sync');
  const db = await getDb();
  const trip = await db.getFirstAsync<LocalTrip>('SELECT * FROM trips WHERE id = ?', [tripId]);
  if (!trip) throw new Error('Trip not found');
  const owner = await getLocalOwner();
  if (owner && owner !== userId) throw new Error('This device holds journals from another account');
  if (!owner) await setLocalOwner(userId);
  if (trip.owner_id) {
    // Someone else's journey: an admin may update it, never take it over.
    if (trip.my_role !== 'admin') throw new Error('Only the owner or an admin can change this journey');
    const { user_id: _owner, ...patch } = tripToRemote(trip, userId);
    const { error } = await supabase.from('trips').update(patch).eq('id', trip.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('trips').upsert(tripToRemote(trip, userId));
    if (error) throw new Error(error.message);
  }
  await markSynced('trips', trip.id, trip.updated_at);
}


/**
 * Whether this account already has a journal in the cloud (from another phone, or before a
 * reinstall). Used once per phone to decide if cloud backup starts on, so it comes back. Throws when
 * the cloud can't be asked (offline), so the caller can ask again later instead of guessing.
 */
export async function hasCloudJournal(userId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) throw new Error('No cloud');
  for (const table of ['trips', 'entries']) {
    const { data, error } = await supabase.from(table).select('id').eq('user_id', userId).limit(1);
    if (error) throw new Error(`${table}: ${error.message}`);
    if (data && data.length) return true;
  }
  return false;
}
