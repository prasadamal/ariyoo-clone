import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteStoryCard } from './storyCard';
import { addPendingStop, finishStop, flushPendingStops, type PendingStop, type StopServer } from './storyStopQueue';
import { supabase } from './supabase';

/**
 * Turning a trip link off on the server. It goes straight there, never with the backup: that may be
 * sending photos for minutes, or be switched off. Only the one setting changes (visibility, for
 * that link id), so nothing else leaves the phone when backup is off.
 */
function stopServer(client: NonNullable<typeof supabase>): StopServer {
  return {
    async turnOff(stop) {
      const { error } = await client.from('trips').update({ visibility: 'private' }).eq('id', stop.tripId).eq('share_id', stop.shareId);
      if (error) throw new Error(error.message);
      // The link card goes with the link.
      await deleteStoryCard(stop.shareId);
    },
    async stillOpens(shareId) {
      const { data, error } = await client.rpc('get_trip_story', { p_share_id: shareId });
      if (error) throw new Error(error.message);
      return Boolean(data);
    },
  };
}

/** Turns this link off now. False when that couldn't be confirmed: it is kept and tried again by itself. */
export async function stopStory(stop: PendingStop): Promise<boolean> {
  await addPendingStop(AsyncStorage, stop);
  return supabase ? finishStop(AsyncStorage, stop, stopServer(supabase)).catch(() => false) : false;
}

/** Finishes link stops that couldn't reach the server earlier. Returns how many are confirmed now. */
export async function flushStoryStops(userId: string): Promise<number> {
  return supabase ? flushPendingStops(AsyncStorage, userId, stopServer(supabase)) : 0;
}
