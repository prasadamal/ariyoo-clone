/**
 * Runs the phone's real backup and sharing code on a real SQLite database, with a stand-in for the
 * cloud that keeps the cloud's rules: nothing is saved for a journey or a moment it doesn't have
 * yet, a story opens only while its link is on, and a link's picture can be removed only while the
 * journey is there. Import this before anything it loads.
 */
import Module from 'node:module';
import { android, openDatabaseAsync } from './standInSqlite';

export const ME = 'me';
const AT = '2026-12-22T19:00:00.000Z';

type Row = Record<string, any>;
type Refusal = { code: string; message: string };

const TABLES = ['trips', 'entries', 'expenses', 'packing_items', 'itinerary_items', 'track_points', 'entry_media'];

/** What the cloud holds, and the switches a test can use. */
export const cloud = {
  rows: {} as Record<string, Map<string, Row>>,
  files: new Set<string>(),
  /** The public pictures of trip links, by link id. */
  cards: new Set<string>(),
  signedIn: ME as string | null,
  /** The sign-in on the phone is over an hour old: it has to be renewed first. */
  oldToken: false,
  online: true,
  refuse: (() => null) as (table: string, row: Row) => Refusal | null,
  /** The phone gets that table's list as it was then (see cloudFetch.ts); a question about certain rows gets today's answer. */
  oldLists: {} as Record<string, Row[]>,
  /** The journeys with other people in them (my_trip_shares) and the cards of those I'm a Trip Partner in. */
  shares: [] as Row[],
  partnerCards: [] as Row[],
  /** My journeys nobody else is in now, with moments of people who left. */
  leftMoments: [] as string[],
  /** What this account may read. */
  readable: (() => true) as (table: string, row: Row) => boolean,
  has: (table: string) => [...cloud.rows[table].keys()].sort(),
};
/** What happens on the phone while the cloud is busy with a call ("upsert entries", "upload photo-1"), once each. */
export const meanwhile = new Map<string, () => Promise<unknown>>();
/** Messages handed to the phone's share sheet. */
export const shared: string[] = [];

async function during(call: string) {
  const happens = meanwhile.get(call);
  meanwhile.delete(call);
  await happens?.();
}
const NO_SIGNAL = { message: 'TypeError: Network request failed', code: '' };

function rule(table: string, row: Row): Refusal | null {
  const refusal = cloud.refuse(table, row);
  if (refusal) return refusal;
  if (table !== 'trips' && !cloud.rows.trips.has(row.trip_id)) return { code: '42501', message: `new row violates row-level security policy for table "${table}"` };
  if (row.entry_id && !cloud.rows.entries.has(row.entry_id)) return { code: '23503', message: `insert or update on table "${table}" violates foreign key constraint "${table}_entry_id_fkey"` };
  return null;
}

function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op = 'select';
  let rows: Row[] = [];
  let patch: Row = {};
  let certainRows = false;
  const run = async () => {
    await during(`${op} ${table}`);
    if (!cloud.online) return { data: null, error: NO_SIGNAL };
    if (!cloud.signedIn) return { data: op === 'select' ? [] : null, error: op === 'select' ? null : { code: '42501', message: 'signed out' } };
    const mine = () => [...cloud.rows[table].values()].filter(r => cloud.readable(table, r) && filters.every(f => f(r)));
    if (op === 'upsert') {
      const error = rows.map(r => rule(table, r)).find(Boolean) ?? null;
      // As the real one: a field only some rows of one request have is emptied in the others, and a new journey is private.
      const fields = [...new Set(rows.flatMap(r => Object.keys(r)))];
      const fresh = table === 'trips' ? { visibility: 'private', share_id: null } : {};
      if (!error) for (const r of rows) cloud.rows[table].set(r.id, { ...fresh, ...cloud.rows[table].get(r.id), ...Object.fromEntries(fields.map(f => [f, r[f] ?? null])), created_at: AT });
      return { data: null, error };
    }
    if (op === 'update') for (const r of mine()) cloud.rows[table].set(r.id, { ...r, ...patch });
    if (op === 'delete') for (const r of mine()) cloud.rows[table].delete(r.id);
    return { data: op !== 'select' ? null : certainRows ? mine() : cloud.oldLists[table] ?? mine(), error: null };
  };
  const query: any = {
    upsert: (r: Row | Row[]) => { op = 'upsert'; rows = [r].flat(); return query; },
    update: (r: Row) => { op = 'update'; patch = r; return query; },
    delete: () => { op = 'delete'; return query; },
    eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return query; },
    neq: (c: string, v: unknown) => { filters.push(r => r[c] !== v); return query; },
    in: (c: string, v: unknown[]) => { certainRows = true; filters.push(r => v.includes(r[c])); return query; },
    then: (done: (v: unknown) => unknown, failed: (e: unknown) => unknown) => run().then(done, failed),
  };
  for (const same of ['select', 'order', 'range', 'or', 'limit']) query[same] = () => query;
  return query;
}

async function rpc(name: string, args: Row = {}) {
  if (!cloud.online) return { data: null, error: NO_SIGNAL };
  if (name === 'my_trip_shares') return { data: cloud.shares, error: null };
  if (name === 'my_trips_with_left_moments') return { data: cloud.leftMoments, error: null };
  if (name === 'partner_trip_cards') return { data: cloud.partnerCards, error: null };
  if (name !== 'get_trip_story') return { data: null, error: null };
  const trip = [...cloud.rows.trips.values()].find(t => t.share_id === args.p_share_id && t.visibility === 'link');
  return { data: trip ? { trip, entries: [...cloud.rows.entries.values()].filter(e => e.trip_id === trip.id) } : null, error: null };
}

const session = () => (cloud.signedIn ? { user: { id: cloud.signedIn }, access_token: 'token' } : null);
const supabase = {
  from,
  rpc,
  auth: {
    getSession: async () => (cloud.oldToken && !cloud.online ? { data: { session: null }, error: NO_SIGNAL } : { data: { session: session() }, error: null }),
    getUser: async () => ({ data: { user: session()?.user ?? null }, error: null }),
  },
  storage: {
    from: (bucket: string) => ({
      remove: async (paths: string[]) => {
        await during(`remove ${bucket}`);
        if (!cloud.online) return { data: null, error: NO_SIGNAL };
        for (const path of paths) {
          if (bucket !== 'story-cards') cloud.files.delete(path);
          else if ([...cloud.rows.trips.values()].some(t => `${t.share_id}.jpg` === path)) cloud.cards.delete(path.replace('.jpg', ''));
        }
        return { data: [], error: null };
      },
    }),
  },
};

const settings = new Map<string, string>();
export const photosOnPhone = new Set<string>();
/** The picture at which the phone's storage is full. */
export const fullPhone = { at: null as string | null };
const standIns: Record<string, unknown> = {
  'expo-sqlite': { openDatabaseAsync },
  'expo-file-system/legacy': {
    documentDirectory: 'file:///phone/',
    getInfoAsync: async (uri: string) => ({ exists: photosOnPhone.has(uri) }),
    deleteAsync: async (uri: string) => { photosOnPhone.delete(uri); },
    readDirectoryAsync: async () => [],
  },
  'expo-crypto': { randomUUID: () => crypto.randomUUID() },
  'react-native': { Platform: { OS: 'android' }, Share: { share: async (m: { message: string }) => { shared.push(m.message); } } },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (k: string) => settings.get(k) ?? null,
      setItem: async (k: string, v: string) => { settings.set(k, v); },
      removeItem: async (k: string) => { settings.delete(k); },
      getAllKeys: async () => [...settings.keys()],
      multiRemove: async (keys: string[]) => { for (const k of keys) settings.delete(k); },
    },
  },
  '../config': { isSupabaseConfigured: true, getShareBaseUrl: () => 'https://example.org/share/', storyLinkUrl: (id: string) => `https://example.org/story/?id=${id}` },
  './supabase': {
    supabase,
    signedInSession: async (signInFirst: string) => {
      const account = session();
      if (!account) throw new Error(signInFirst);
      return account;
    },
  },
  './upload': { uploadFile: async (f: { path: string }) => { cloud.cards.add(f.path.replace('.jpg', '')); return f.path; } },
  './media': {
    ENTRY_MEDIA_BUCKET: 'entry-media',
    uploadEntryMedia: async (m: { userId: string; mediaId: string; localUri: string }) => {
      if (!cloud.online) throw new Error('Unable to resolve host');
      if (cloud.signedIn !== m.userId) throw new Error('Sign in to upload');
      if (!photosOnPhone.has(m.localUri)) throw new Error('File is no longer on this device');
      await during(`upload ${m.mediaId}`);
      const path = `${m.userId}/${m.mediaId}.jpg`;
      cloud.files.add(path);
      return path;
    },
    persistJournalPhoto: async (uri: string, id: string) => {
      if (uri === fullPhone.at) throw new Error('No space left on device');
      const stored = `file:///phone/journal/${id}.jpg`;
      photosOnPhone.add(stored);
      return { uri: stored, mimeType: 'image/jpeg' };
    },
  },
  './video': {},
  './clipShrink': { clipLimitMb: () => 150, shrinkClipsSoon() {} },
};

// Only while these load: every other test sees the real modules.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const realLoad = loader._load;
loader._load = (request, ...rest) => (request in standIns ? standIns[request] : realLoad.call(loader, request, ...rest));
export const { syncAll, syncWordsNow, pushTripNow, backupFinished, withBackupStopped } = require('../sync') as typeof import('../sync');
export const { shareTripStory, stopTripStory, deleteTripAndLink } = require('../shareTrip') as typeof import('../shareTrip');
export const { uploadStoryCard } = require('../storyCard') as typeof import('../storyCard');
export const { ensureEverydayTrip } = require('../everyday') as typeof import('../everyday');
export const { saveSharedMoment } = require('../shareIn') as typeof import('../shareIn');
export const tripDates = require('../tripDates') as typeof import('../tripDates');
export const phone = require('../localDb') as typeof import('../localDb');
loader._load = realLoad;

const waiting = { sync_status: 'pending', updated_at: AT };
export const add = {
  trip: (id: string) =>
    phone.upsertTrip({ id, title: id, trip_type: 'solo', destination: null, starts_on: null, ends_on: null, visibility: 'private', companions: null, status: 'active', notes: null, share_id: null, place_key: null, open_to_meet: 0, currency: 'INR', budget_total: null, dest_lat: null, dest_lng: null, ...waiting } as Parameters<typeof phone.upsertTrip>[0]),
  moment: (id: string, trip_id = 'trip') =>
    phone.upsertEntry({ id, trip_id, recorded_at: AT, body: id, mood: null, place_name: null, weather: null, latitude: null, longitude: null, altitude_m: null, ...waiting }),
  photo: (id: string, entry_id: string, trip_id = 'trip') => {
    const local_uri = `file:///phone/photos/${id}.jpg`;
    photosOnPhone.add(local_uri);
    return phone.upsertEntryMedia({ id, trip_id, entry_id, local_uri, storage_path: null, mime_type: 'image/jpeg', ...waiting });
  },
  money: (id: string, entry_id: string | null, trip_id = 'trip') =>
    phone.upsertExpense({ id, trip_id, category: 'food', amount: 10, currency: 'INR', note: null, spent_on: '2026-12-22', paid_by: null, split_with: '[]', entry_id, ...waiting }),
  plan: (id: string, trip_id = 'trip') =>
    phone.upsertItineraryItem({ id, trip_id, day_index: 0, title: id, notes: null, start_time: null, place_name: null, done: 0, sort_order: 0, ...waiting }),
  routePoint: (id: string, trip_id = 'trip') =>
    phone.insertTrackPoint({ id, trip_id, recorded_at: AT, latitude: 9.9, longitude: 76.2, altitude_m: null, accuracy_m: null }, 'pending'),
};

const slow = new Set<() => void>();
/** Makes that photo's upload wait: `begun` tells when it started, `finish` lets it go on. */
export function slowUpload(id: string) {
  let finish!: () => void;
  const until = new Promise<void>(resolve => { finish = resolve; });
  slow.add(finish);
  const begun = new Promise<void>(resolve => { meanwhile.set(`upload ${id}`, () => { resolve(); return until; }); });
  return { begun, finish };
}

/** An empty cloud, and a phone with one journey ("trip"). */
export async function freshStart() {
  // Whatever a failed test left waiting ends first, so it can't fail the next one.
  for (const finish of slow) finish();
  slow.clear();
  await backupFinished();
  for (const t of TABLES) cloud.rows[t] = new Map();
  cloud.files.clear();
  cloud.cards.clear();
  cloud.online = true;
  cloud.signedIn = ME;
  cloud.oldToken = false;
  cloud.refuse = () => null;
  cloud.oldLists = {};
  cloud.shares = [];
  cloud.partnerCards = [];
  cloud.leftMoments = [];
  cloud.readable = () => true;
  meanwhile.clear();
  settings.clear();
  photosOnPhone.clear();
  fullPhone.at = null;
  shared.length = 0;
  // As on a busy phone, and more often: every seventh call to the diary is refused once (refusedCall.ts).
  android.refuses = () => android.calls.length % 7 === 0;
  const db = await phone.getDb();
  for (const t of [...TABLES, 'deleted_records']) await db.execAsync(`DELETE FROM ${t}`);
  await add.trip('trip');
}
