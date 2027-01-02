/** Trip Partners rules with no phone dependencies (unit-tested). See tripPartners.ts for the cloud calls. */

export type PartnerStatus = 'ok' | 'none' | 'self' | 'already' | 'invited' | 'later' | 'full' | 'busy' | 'private' | 'not_owner';

/** The one plain line the invite box shows for each answer from the server. */
export function partnerStatusLine(status: PartnerStatus, handle: string, name?: string | null): string {
  const who = name || `@${handle}`;
  switch (status) {
    case 'ok':
      return `${who} accepts in their own Wayfare. The invite ends after 14 days.`;
    case 'none':
      return `No traveller called @${handle}. Check the spelling with them.`;
    case 'self':
      return 'That\u2019s you. You already own this trip.';
    case 'already':
      return `${who} is already in this trip.`;
    case 'invited':
      return `${who} is already invited. The invite waits in their Wayfare.`;
    case 'later':
      return `${who} can\u2019t be invited to this trip right now. Try again in a few days.`;
    case 'full':
      return 'A trip can have up to 10 Trip Partners, counting waiting invites.';
    case 'busy':
      return 'You\u2019ve sent a lot of invites today. Try again tomorrow.';
    case 'private':
      return 'Your everyday journal stays private.';
    default:
      return 'Only the trip\u2019s owner can invite Trip Partners.';
  }
}

/** Why the cloud didn't take a partner's moment or photo. Its own limits already come in plain words. */
export function partnerRefusalLine(title: string, message: string): string | null {
  if (/row-level security/i.test(message)) return `Adding to ${title} is closed. What you wrote is safe here.`;
  return /^(You added|You have added|A moment can have|Trip Partners add)/.test(message) ? `${title}: ${message}` : null;
}

/** A partner's journey as the trips table row the app's sync expects: never notes, budget or a link. */
export function partnerTripRow(card: {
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
}) {
  return {
    id: card.trip_id,
    user_id: card.owner_id,
    title: card.title,
    trip_type: card.trip_type,
    destination: card.destination,
    starts_on: card.starts_on,
    ends_on: card.ends_on,
    status: card.status,
    created_at: card.created_at,
    updated_at: card.updated_at,
    visibility: 'private',
    companions: null,
    notes: null,
    share_id: null,
    place_key: null,
    open_to_meet: false,
    currency: 'INR',
    budget_total: null,
    dest_lat: null,
    dest_lng: null,
    cover_layout: null,
  };
}

/** How far back the owner's "X added N moments" line looks. */
export const PARTNER_NEWS_DAYS = 7;
/** How many closed moment ids one journey keeps on this phone (the newest are kept). */
export const PARTNER_NEWS_SEEN_MAX = 400;

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "today", "yesterday" or "on Tue 29 Dec", by this phone's calendar day. */
export function partnerNewsWhen(at: Date, now: Date): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(now) - day(at)) / DAY_MS);
  if (diff <= 0) return 'today';
  if (diff === 1) return 'yesterday';
  return `on ${WEEKDAYS[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()]}`;
}

/**
 * The owner's line about what Trip Partners added: only moments they haven't closed on this phone,
 * from the last week, counted once each (an edit or a re-sync doesn't add one). The day word is true:
 * "today", "yesterday", a date, or none when the moments span several days.
 */
export function partnerNewsLine(
  entries: ReadonlyArray<{ id: string; author_id?: string | null; updated_at: string }>,
  partnerIds: ReadonlyArray<string>,
  names: Readonly<Record<string, string | undefined>>,
  seen: ReadonlySet<string>,
  now: Date = new Date()
): { id: string; text: string; ids: string[] } | null {
  if (!partnerIds.length) return null;
  const since = now.getTime() - PARTNER_NEWS_DAYS * DAY_MS;
  const counts = new Map<string, number>();
  const ids: string[] = [];
  const days = new Set<string>();
  let newest = 0;
  for (const e of entries) {
    if (!e.author_id || !partnerIds.includes(e.author_id) || seen.has(e.id) || ids.includes(e.id)) continue;
    const at = new Date(e.updated_at).getTime();
    if (!(at > since)) continue;
    ids.push(e.id);
    counts.set(e.author_id, (counts.get(e.author_id) ?? 0) + 1);
    days.add(partnerNewsWhen(new Date(at), now));
    newest = Math.max(newest, at);
  }
  if (!ids.length) return null;
  const who = [...counts.keys()];
  const first = (id: string) => (names[id] || 'A partner').split(' ')[0];
  const people = who.length === 1 ? first(who[0]) : who.length === 2 ? `${first(who[0])} and ${first(who[1])}` : `${first(who[0])} and ${who.length - 1} others`;
  const n = ids.length;
  const what = `${n} ${n === 1 ? 'moment' : 'moments'}`;
  const when = days.size === 1 ? ` ${partnerNewsWhen(new Date(newest), now)}` : '';
  return { id: who[0], text: `${people} added ${days.size === 1 ? what : `${what} this week`}${when}`, ids };
}
