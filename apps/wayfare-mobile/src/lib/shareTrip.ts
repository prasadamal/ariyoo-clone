import AsyncStorage from '@react-native-async-storage/async-storage';
import { Share } from 'react-native';
import { uuid } from './id';
import { getShareBaseUrl, isSupabaseConfigured, storyLinkUrl } from '../config';
import { getLocalOwner, pushWordsNow, syncAll } from './sync';
import { supabase } from './supabase';
import { countTripPendingUploads, deleteTrip, getTrip, updateTrip, type LocalTrip } from './localDb';
import { storyShareId, type StopOutcome } from './storyLink';
import { wordsForLink } from './transcript';
import { addPendingStop } from './storyStopQueue';
import { flushStoryStops, stopStory } from './storyStops';

/** Turns on the read-only link (synced on next sync / pushTripNow). */
export async function enableTripShareLink(trip: LocalTrip): Promise<string> {
  const shareId = trip.share_id ?? uuid();
  await updateTrip(trip.id, { share_id: shareId, visibility: 'link' });
  return shareId;
}

export async function disableTripShareLink(trip: LocalTrip) {
  await updateTrip(trip.id, { visibility: 'private' });
}

export function buildShareUrls(shareId: string) {
  const web = `${getShareBaseUrl()}?id=${encodeURIComponent(shareId)}`;
  const app = `wayfare://share/${shareId}`;
  return { web, app };
}

export async function shareTripLink(trip: LocalTrip) {
  const shareId = await enableTripShareLink(trip);
  const { web, app } = buildShareUrls(shareId);
  await Share.share({
    message: `Follow my Wayfare journey: ${trip.title}\n\n${web}\n\nOpen in the app: ${app}`,
    title: `Share ${trip.title}`,
  });
  return shareId;
}

/** @deprecated use shareTripLink */
export const copyShareTrip = shareTripLink;

export type SharedTripPayload = {
  trip: {
    title: string;
    destination: string | null;
    trip_type: string;
    starts_on: string | null;
    ends_on: string | null;
    status?: string;
  };
  author?: { display_name: string; username?: string | null; tier?: string };
  stats?: { route_km: number; entry_count: number };
  route?: [number, number][];
  entries: Array<{
    recorded_at: string;
    body: string | null;
    mood: string | null;
    place_name: string | null;
    weather?: string | null;
  }>;
};

/** null: the link was turned off (or never existed). Throws when the server can't be reached. */
export async function fetchSharedTrip(shareId: string): Promise<SharedTripPayload | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  // Old read-only links share their id with the story link, so they open through the story
  // reader (the older get_shared_trip reader was removed).
  const { data, error } = await supabase.rpc('get_trip_story', { p_share_id: shareId });
  if (error) throw error;
  if (!data) return null;
  const story = data as {
    trip: SharedTripPayload['trip'];
    author?: string | null;
    moments?: Array<{ recorded_at: string; body: string | null; mood: string | null; place_name: string | null }>;
  };
  const entries = (story.moments ?? []).map(m => ({
    recorded_at: m.recorded_at,
    body: wordsForLink(m.body, m.place_name),
    mood: m.mood,
    place_name: m.place_name,
  }));
  return {
    trip: story.trip,
    author: story.author ? { display_name: story.author } : undefined,
    stats: { route_km: 0, entry_count: entries.length },
    route: [],
    entries,
  };
}

/** How long a new trip link waits for photos that are still uploading. */
const PHOTO_WAIT_MS = 10_000;

/** Waits for the work, but no longer than this. The work itself goes on. */
function waitAtMost(work: Promise<unknown>, ms: number) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(resolve, ms);
    const done = () => { clearTimeout(timer); resolve(); };
    work.then(done, done);
  });
}

/**
 * Trip story: a link family can open in a browser. It shows the journey's moments, photos, moods
 * and typed place names; never money, routes, GPS points or voice notes (see get_trip_story).
 * Starting to share makes a fresh link. The journey and its moments are uploaded first, and the
 * link is offered only once the page answers; if it can't be published, sharing is undone.
 *
 * They go up ahead of a backup that is still sending photos. Joining that one made the first link
 * fail: turning backup on for the link starts it, and it had already sent the journey without the link.
 */
export async function shareTripStory(
  trip: LocalTrip,
  userId: string,
  opts: { openShare?: boolean; beforeShare?: (trip: LocalTrip) => Promise<unknown>; photoWaitMs?: number } = {}
): Promise<{ url: string; pendingUploads: number }> {
  if (!supabase) throw new Error('Sign in to share a story');
  const wasLive = trip.visibility === 'link' && Boolean(trip.share_id);
  const shareId = storyShareId(trip, uuid);
  await updateTrip(trip.id, { share_id: shareId, visibility: 'link' });
  const sent = await pushWordsNow(userId, trip.id).then(() => true, () => false);
  const check = sent ? await supabase.rpc('get_trip_story', { p_share_id: shareId }).then(r => r, () => ({ data: null, error: true })) : null;
  if (!check?.data || check.error) {
    if (!wasLive) {
      await updateTrip(trip.id, { share_id: trip.share_id, visibility: trip.visibility });
      // The upload may have reached the server even though the check failed, so the new link is
      // also turned off there, now or on a later open (a link that never arrived just drops out).
      await addPendingStop(AsyncStorage, { userId, tripId: trip.id, shareId });
      void flushStoryStops(userId).catch(() => undefined);
    }
    throw new Error('Couldn\u2019t publish the story. Check your connection and try again.');
  }
  // Photos are mostly up within seconds, and then the first person to open the link sees them. When
  // there are many, or the connection is slow, the link doesn't wait for them all (the toast says so).
  await waitAtMost(syncAll(userId), opts.photoWaitMs ?? PHOTO_WAIT_MS);
  const pendingUploads = await countTripPendingUploads(trip.id);
  const url = storyLinkUrl(shareId);
  // The wide link card chats show for the link (made before the share sheet opens, so the first chat gets it).
  if (opts.beforeShare) {
    const live = await getTrip(trip.id).catch(() => null);
    if (live) await opts.beforeShare(live).catch(() => undefined);
  }
  // The recap screen shares the link inside its own picture caption instead of a separate sheet.
  if (opts.openShare !== false) await Share.share({ message: `${trip.title} on Wayfare: follow along, day by day.\n${url}`, title: trip.title });
  return { url, pendingUploads };
}

/**
 * Stops the story link. It's 'stopped' only when the server has the change and the page no
 * longer answers. Otherwise it's 'pending': the stop is kept in its own list and retried whenever
 * the app is open and signed in, even with cloud backup off, until the server confirms it.
 */
export async function stopTripStory(trip: LocalTrip, userId: string | null): Promise<StopOutcome> {
  await disableTripShareLink(trip);
  if (!trip.share_id) return 'stopped';
  if (!userId) return 'pending';
  return (await stopStory({ userId, tripId: trip.id, shareId: trip.share_id })) ? 'stopped' : 'pending';
}

/**
 * Deletes a journey of your own, and turns off a trip link it has. The deletion reaches the cloud
 * with the next backup, which can be minutes away while photos upload and never comes with backup
 * off: the link kept opening until then.
 */
export async function deleteTripAndLink(trip: LocalTrip, userId: string | null) {
  const owner = userId ?? (await getLocalOwner());
  const stop = owner && trip.share_id && !trip.owner_id ? { userId: owner, tripId: trip.id, shareId: trip.share_id } : null;
  if (stop) await addPendingStop(AsyncStorage, stop); // noted first: it is finished even if the app closes now
  await deleteTrip(trip.id);
  if (stop) void flushStoryStops(stop.userId).catch(() => undefined);
}
