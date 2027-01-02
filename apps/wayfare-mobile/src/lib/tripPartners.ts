import AsyncStorage from '@react-native-async-storage/async-storage';
import { withJournalLock } from './journalGate';
import { forgetTrip, moveMyPendingMoments } from './localDb';
import { ENTRY_MEDIA_BUCKET } from './media';
import { supabase } from './supabase';
import { PARTNER_NEWS_SEEN_MAX, partnerStatusLine, type PartnerStatus } from './tripPartnersRules';

/**
 * Trip Partners: the owner invites people from the trip by username; they accept in their own Wayfare and
 * add moments with their initials on them. The server decides everything (supabase/migrations/
 * 20261229120000_trip_partners.sql); these are its calls. Off until it launches (PARTNERS_ENABLED).
 */

export { partnerStatusLine, type PartnerStatus } from './tripPartnersRules';

export type PartnerPreview = {
  status: PartnerStatus;
  user_id: string | null;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
};

export type WaitingInvite = { user_id: string; username: string | null; display_name: string | null; avatar_path: string | null; invited_at: string };

export type MyPartnerInvite = {
  trip_id: string;
  title: string;
  destination: string | null;
  starts_on: string | null;
  ends_on: string | null;
  owner_id: string;
  owner_username: string | null;
  owner_name: string | null;
  owner_avatar_path: string | null;
  invited_at: string;
  ends_at: string;
};

export type PartnerTripCard = {
  trip_id: string;
  title: string;
  trip_type: string;
  destination: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  owner_id: string;
  owner_username: string | null;
  owner_name: string | null;
  can_add: boolean;
};

function cloud() {
  if (!supabase) throw new Error('Cloud is not configured');
  return supabase;
}

const first = <T,>(data: unknown) => ((data as T[] | null) ?? [])[0] ?? null;

/** What inviting this username would do, without inviting. */
export async function previewPartner(tripId: string, handle: string): Promise<PartnerPreview> {
  const { data, error } = await cloud().rpc('preview_trip_partner', { p_trip: tripId, p_username: handle });
  if (error) throw error;
  return first<PartnerPreview>(data) ?? { status: 'none', user_id: null, username: null, display_name: null, avatar_path: null };
}

/** Sends the invite. Status 'ok' means it was sent; anything else says why not (partnerStatusLine). */
export async function invitePartner(tripId: string, handle: string): Promise<PartnerPreview> {
  const { data, error } = await cloud().rpc('invite_trip_partner', { p_trip: tripId, p_username: handle });
  if (error) throw error;
  return first<PartnerPreview>(data) ?? { status: 'none', user_id: null, username: null, display_name: null, avatar_path: null };
}

/** The owner's waiting invites for one journey. */
export async function waitingInvites(tripId: string): Promise<WaitingInvite[]> {
  const { data, error } = await cloud().rpc('trip_partner_invites_for', { p_trip: tripId });
  if (error) throw error;
  return (data as WaitingInvite[] | null) ?? [];
}

export async function cancelInvite(tripId: string, userId: string) {
  const { error } = await cloud().rpc('cancel_trip_partner_invite', { p_trip: tripId, p_user: userId });
  if (error) throw error;
}

/** Invites waiting for me, newest first. */
export async function myPartnerInvites(): Promise<MyPartnerInvite[]> {
  const { data, error } = await cloud().rpc('my_partner_invites');
  if (error) throw error;
  return (data as MyPartnerInvite[] | null) ?? [];
}

export type InviteAnswer = 'accepted' | 'declined' | 'gone' | 'full';

/** Accept, decline, or decline and stop that owner inviting me again. */
export async function answerInvite(tripId: string, accept: boolean, block = false): Promise<InviteAnswer> {
  const { data, error } = await cloud().rpc('answer_trip_partner_invite', { p_trip: tripId, p_accept: accept, p_block: block });
  if (error) throw error;
  return String(data) as InviteAnswer;
}

/** The journeys I'm a partner in: their title, dates and place, never notes or money. */
export async function partnerTripCards(): Promise<PartnerTripCard[]> {
  const { data, error } = await cloud().rpc('partner_trip_cards');
  if (error) throw error;
  return (data as PartnerTripCard[] | null) ?? [];
}

/**
 * Leave a journey I'm a partner in. Keeping my moments leaves them in the journey; otherwise they're
 * deleted, with their photo files. Moments that never uploaded go to my own journal either way.
 */
export async function leaveAsPartner(tripId: string, deleteMoments: boolean) {
  const { data, error } = await cloud().rpc('leave_trip_partner', { p_trip: tripId, p_delete_moments: deleteMoments });
  if (error) throw error;
  const paths = ((data as { storage_path: string | null }[] | null) ?? []).map(r => r.storage_path).filter((p): p is string => Boolean(p));
  // Files in my own folder: a failure here leaves an unused file, never someone else's.
  for (let i = 0; i < paths.length; i += 100) {
    await cloud().storage.from(ENTRY_MEDIA_BUCKET).remove(paths.slice(i, i + 100)).catch(() => undefined);
  }
  // In a turn of its own, so a backup that is running can't put half of the journey back.
  await withJournalLock(async () => {
    await moveMyPendingMoments(tripId, deleteMoments);
    await forgetTrip(tripId);
  });
  await forgetCanAdd(tripId);
}

/** The owner removes a partner: their moments stay, or move to the partner's own journal. */
export async function removePartner(tripId: string, userId: string, keepMoments: boolean) {
  const { error } = await cloud().rpc('remove_trip_partner', { p_trip: tripId, p_user: userId, p_keep_moments: keepMoments });
  if (error) throw error;
}

/** The owner takes one partner's moment out of the journey; it moves to the partner's own journal. */
export async function takeOutMoment(entryId: string) {
  const { error } = await cloud().rpc('take_out_partner_moment', { p_entry: entryId });
  if (error) throw error;
}

export async function setPartnersPaused(tripId: string, paused: boolean) {
  const { error } = await cloud().rpc('set_trip_partners_paused', { p_trip: tripId, p_paused: paused });
  if (error) throw error;
}

// --- what this phone remembers -----------------------------------------------------------

const CAN_ADD_KEY = 'wayfare_partner_can_add_v1';

/** Whether I may add to each journey I'm a partner in, as the last backup saw it. */
export async function rememberCanAdd(cards: Pick<PartnerTripCard, 'trip_id' | 'can_add'>[]) {
  await AsyncStorage.setItem(CAN_ADD_KEY, JSON.stringify(Object.fromEntries(cards.map(c => [c.trip_id, c.can_add])))).catch(() => undefined);
}

export async function partnerCanAdd(tripId: string): Promise<boolean> {
  const raw = await AsyncStorage.getItem(CAN_ADD_KEY).catch(() => null);
  if (!raw) return true;
  const map = JSON.parse(raw) as Record<string, boolean>;
  return map[tripId] !== false;
}

async function forgetCanAdd(tripId: string) {
  const raw = await AsyncStorage.getItem(CAN_ADD_KEY).catch(() => null);
  if (!raw) return;
  const map = JSON.parse(raw) as Record<string, boolean>;
  delete map[tripId];
  await AsyncStorage.setItem(CAN_ADD_KEY, JSON.stringify(map)).catch(() => undefined);
}

const QUIET_KEY = 'wayfare_partner_line_off_v1';

/** The owner's "Show when partners add" switch, per journey, on this phone. */
export async function partnerLineOn(tripId: string): Promise<boolean> {
  const raw = await AsyncStorage.getItem(QUIET_KEY).catch(() => null);
  return !(raw ? (JSON.parse(raw) as string[]) : []).includes(tripId);
}

export async function setPartnerLineOn(tripId: string, on: boolean) {
  const raw = await AsyncStorage.getItem(QUIET_KEY).catch(() => null);
  const off = new Set(raw ? (JSON.parse(raw) as string[]) : []);
  if (on) off.delete(tripId);
  else off.add(tripId);
  await AsyncStorage.setItem(QUIET_KEY, JSON.stringify([...off])).catch(() => undefined);
}


const NEWS_SEEN_KEY = 'wayfare_partner_news_seen_v1';

/** Partner moments the owner has closed the "added moments" line for, per journey, on this phone. */
export async function partnerNewsSeen(tripId: string): Promise<Set<string>> {
  const raw = await AsyncStorage.getItem(NEWS_SEEN_KEY).catch(() => null);
  try {
    const map = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    return new Set(map[tripId] ?? []);
  } catch {
    return new Set();
  }
}

/** Closes the line for these moments; it comes back only when a partner adds a newer one. */
export async function closePartnerNews(tripId: string, ids: string[]) {
  const raw = await AsyncStorage.getItem(NEWS_SEEN_KEY).catch(() => null);
  let map: Record<string, string[]> = {};
  try {
    map = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
  } catch {
    map = {};
  }
  const kept = [...(map[tripId] ?? []).filter(id => !ids.includes(id)), ...ids];
  map[tripId] = kept.slice(-PARTNER_NEWS_SEEN_MAX);
  await AsyncStorage.setItem(NEWS_SEEN_KEY, JSON.stringify(map)).catch(() => undefined);
}
