/**
 * Trip friends: someone who was on the trip adds their own moments from the trip link page
 * (ariyoo.app). The owner switches it on per journey, then answers requests with Allow or Not now,
 * or adds someone by username. Everything is enforced on the server (20261225090000_trip_friends.sql);
 * these are the app's calls. Behind TRIP_FRIENDS_ENABLED.
 */
import { storyLinkUrl } from '../config';
import { cleanHandle, isMissingFunction, validHandle } from './crew';
import { supabase } from './supabase';

export type TripFriend = { user_id: string; username: string | null; display_name: string | null; avatar_path: string | null };
export type TripFriendRequest = TripFriend & { asked_at: string };
export type TripFriendsState = { can_ask: boolean; requests: TripFriendRequest[]; editors: TripFriend[] };

export const friendName = (p: Pick<TripFriend, 'display_name' | 'username'>) => p.display_name || (p.username ? `@${p.username}` : 'A friend');

/** Friendly words for whatever went wrong. */
export function friendsError(e: unknown): string {
  const err = e as { code?: string; message?: string } | null;
  if (isMissingFunction(err)) return "This isn't switched on on the server yet.";
  const msg = err?.message ?? (e instanceof Error ? e.message : '');
  if (/network|fetch/i.test(msg)) return "You're offline. Try again when you have signal.";
  return msg || 'Something went wrong. Try again.';
}

export async function loadTripFriends(tripId: string): Promise<TripFriendsState> {
  if (!supabase) throw new Error('Cloud is not configured');
  const { data, error } = await supabase.rpc('trip_friends', { p_trip: tripId });
  if (error) throw error;
  const d = (data ?? {}) as Partial<TripFriendsState>;
  return { can_ask: Boolean(d.can_ask), requests: d.requests ?? [], editors: d.editors ?? [] };
}

export async function setFriendsCanAsk(tripId: string, on: boolean) {
  if (!supabase) throw new Error('Cloud is not configured');
  const { error } = await supabase.rpc('set_trip_friends_can_ask', { p_trip: tripId, p_on: on });
  if (error) throw error;
}

/** Allow or Not now. Answers 'allowed', 'declined', or what the request had already become. */
export async function answerRequest(tripId: string, userId: string, allow: boolean): Promise<string> {
  if (!supabase) throw new Error('Cloud is not configured');
  const { data, error } = await supabase.rpc('decide_trip_edit', { p_trip: tripId, p_user: userId, p_allow: allow });
  if (error) throw error;
  return String(data);
}

/** Lets someone add by their exact username (they must have signed in to Wayfare once). */
export async function addFriendByUsername(tripId: string, handle: string) {
  if (!supabase) throw new Error('Cloud is not configured');
  const clean = cleanHandle(handle);
  if (!validHandle(clean)) throw new Error('That username looks wrong. Usernames are 3 to 24 letters, numbers, dots or underscores.');
  const { error } = await supabase.rpc('add_trip_member', { p_trip: tripId, p_username: clean, p_role: 'editor' });
  if (error) throw error;
}

/** Stops a friend adding. What they added stays; they can't ask again from the same account. */
export async function removeFriend(tripId: string, userId: string) {
  if (!supabase) throw new Error('Cloud is not configured');
  const { error } = await supabase.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', userId).eq('role', 'editor');
  if (error) throw error;
}

/** The trip link with #add: shows the sign-in line to that friend even while the switch is off. */
export const friendLinkUrl = (shareId: string) => `${storyLinkUrl(shareId)}#add`;
