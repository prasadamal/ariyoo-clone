import { uuid } from '../lib/id';
import { prepareImage, uploadFile } from '../lib/upload';
import { CommunityError, currentUserId, db, friendly, rpc } from './client';
import type { MyProfile, PublicProfile, TravellerSummary } from './types';

const MY_PROFILE_COLUMNS =
  'id, username, display_name, bio, avatar_path, home_region, home_country, travel_styles, languages, tier, privacy_default, ' +
  'is_discoverable, allow_messages, guidelines_accepted_at, verified_km, max_altitude_m, trips_count, followers_count, ' +
  'following_count, posts_count';

export async function fetchMyProfile(userId: string): Promise<MyProfile | null> {
  const { data, error } = await db().from('profiles').select(MY_PROFILE_COLUMNS).eq('id', userId).maybeSingle();
  if (error) throw new CommunityError(friendly(error));
  if (!data) return null;
  const row = data as unknown as MyProfile;
  return {
    ...row,
    travel_styles: row.travel_styles ?? [],
    languages: row.languages ?? [],
    verified_km: Number(row.verified_km ?? 0),
    max_altitude_m: Number(row.max_altitude_m ?? 0),
  };
}

export type ProfilePatch = Partial<
  Pick<
    MyProfile,
    | 'username'
    | 'display_name'
    | 'bio'
    | 'avatar_path'
    | 'home_region'
    | 'home_country'
    | 'travel_styles'
    | 'languages'
    | 'is_discoverable'
    | 'allow_messages'
    | 'privacy_default'
    | 'guidelines_accepted_at'
  >
>;

export async function updateMyProfile(patch: ProfilePatch) {
  const userId = await currentUserId();
  const { error } = await db()
    .from('profiles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) {
    if (/profiles_username_key|duplicate key/i.test(error.message)) throw new CommunityError('That username is taken.');
    if (/profiles_username_format/i.test(error.message)) {
      throw new CommunityError('Usernames are 3–24 characters: lowercase letters, numbers, dots and underscores.');
    }
    throw new CommunityError(friendly(error));
  }
}

export async function touchLastActive() {
  try {
    const userId = await currentUserId();
    await db().from('profiles').update({ last_active_at: new Date().toISOString() }).eq('id', userId);
  } catch {
    // best effort
  }
}

export async function usernameAvailable(username: string) {
  return rpc<boolean>('username_available', { p_username: username });
}

export function normalizeUsername(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 24);
}

export async function uploadAvatar(localUri: string, size?: { width?: number; height?: number }) {
  const userId = await currentUserId();
  const img = await prepareImage(localUri, 640, 0.85, size);
  const path = `${userId}/avatar-${uuid()}.jpg`;
  await uploadFile({ bucket: 'avatars', path, localUri: img.uri, contentType: 'image/jpeg' });
  return path;
}

export async function getProfile(params: { id?: string; username?: string }): Promise<PublicProfile | null> {
  const rows = await rpc<PublicProfile[]>('get_profile', {
    p_user: params.id ?? null,
    p_username: params.username ?? null,
  });
  const p = rows?.[0];
  if (!p) return null;
  return { ...p, verified_km: Number(p.verified_km ?? 0), max_altitude_m: Number(p.max_altitude_m ?? 0) };
}

export async function follow(userId: string) {
  const me = await currentUserId();
  const { error } = await db().from('follows').insert({ follower_id: me, followee_id: userId });
  if (error && !/duplicate key/i.test(error.message)) throw new CommunityError(friendly(error));
}

export async function unfollow(userId: string) {
  const me = await currentUserId();
  const { error } = await db().from('follows').delete().eq('follower_id', me).eq('followee_id', userId);
  if (error) throw new CommunityError(friendly(error));
}

export async function removeFollower(userId: string) {
  const me = await currentUserId();
  const { error } = await db().from('follows').delete().eq('follower_id', userId).eq('followee_id', me);
  if (error) throw new CommunityError(friendly(error));
}

export async function searchTravellers(query: string) {
  if (query.trim().length < 2) return [];
  return rpc<TravellerSummary[]>('search_travellers', { p_query: query.trim(), p_limit: 25 });
}

export async function suggestedTravellers(limit = 12) {
  return rpc<TravellerSummary[]>('suggested_travellers', { p_limit: limit });
}

export async function listFollows(userId: string, direction: 'followers' | 'following', before?: string) {
  return rpc<(TravellerSummary & { followed_at: string })[]>('list_follows', {
    p_user: userId,
    p_direction: direction,
    p_before: before ?? null,
    p_limit: 50,
  });
}

export async function block(userId: string) {
  const me = await currentUserId();
  const { error } = await db().from('blocks').insert({ blocker_id: me, blocked_id: userId });
  if (error && !/duplicate key/i.test(error.message)) throw new CommunityError(friendly(error));
}

export async function unblock(userId: string) {
  const me = await currentUserId();
  const { error } = await db().from('blocks').delete().eq('blocker_id', me).eq('blocked_id', userId);
  if (error) throw new CommunityError(friendly(error));
}

export async function listBlocked(): Promise<TravellerSummary[]> {
  const rows = await rpc<{ id: string; username: string | null; display_name: string | null; avatar_path: string | null }[]>(
    'my_blocked_profiles'
  );
  return rows.map(r => ({ ...r, tier: 'traveler' }));
}

/**
 * Deletes the account. First every file the person uploaded (photos, voice notes, profile photo),
 * page by page and checked: if any file is left (offline, a failed removal), the account is NOT
 * deleted and the person is asked to try again, which carries on where it stopped. Then the
 * account itself (the database cascades every row).
 */
export async function deleteMyAccount() {
  const me = await currentUserId();
  const client = db();
  for (let attempt = 0; attempt < 2; attempt++) {
    let left = 0;
    for (const bucket of ['entry-media', 'avatars', 'post-media']) {
      const files = await listAllFiles(bucket, me);
      for (let i = 0; i < files.length; i += 100) {
        const { error } = await client.storage.from(bucket).remove(files.slice(i, i + 100));
        if (error) throw new CommunityError('Could not delete your photos and voice notes. Check your connection and try again; nothing else was deleted.');
      }
      left += (await listAllFiles(bucket, me)).length;
    }
    if (left === 0) break;
    if (attempt === 1) throw new CommunityError('Some of your files could not be deleted yet. Try again in a minute; your account stays until they are gone.');
  }
  await removeMyStoryCards(me);
  await rpc('delete_my_account');
}

/**
 * After deleteMyAccount: the account no longer exists server-side, so only the local session is
 * cleared. Called once the phone cleanup has run, because signing out rebuilds the screens.
 */
export async function clearDeletedAccountSession() {
  await db().auth.signOut({ scope: 'local' }).catch(() => undefined);
}

/**
 * Link cards (story-cards/<share id>.jpg) are public pictures named by the link, not filed under the
 * person's folder, so they are found through the journeys. Only the owner can remove them, and only
 * while the journey row still exists, so this runs before the account (and its journeys) go.
 */
async function removeMyStoryCards(me: string) {
  const client = db();
  const { data, error } = await client.from('trips').select('share_id').eq('user_id', me).not('share_id', 'is', null);
  if (error) throw new CommunityError('Could not check your shared journeys. Check your connection and try again; nothing was deleted.');
  const names = (data ?? []).map(r => `${(r as { share_id: string }).share_id}.jpg`);
  for (let i = 0; i < names.length; i += 100) {
    const { error: removeError } = await client.storage.from('story-cards').remove(names.slice(i, i + 100));
    if (removeError) throw new CommunityError('Could not delete your journey link pictures. Check your connection and try again; nothing else was deleted.');
  }
}

/** Every file under a folder, all pages and subfolders. A listing error stops deletion (throws). */
async function listAllFiles(bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  const PAGE = 1000;
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db().storage.from(bucket).list(prefix, { limit: PAGE, offset });
    if (error) throw new CommunityError('Could not check your files. Check your connection and try again; nothing was deleted.');
    for (const item of data ?? []) {
      const path = `${prefix}/${item.name}`;
      // Folders have no id/metadata in storage listings.
      if (item.id) out.push(path);
      else out.push(...(await listAllFiles(bucket, path)));
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}
