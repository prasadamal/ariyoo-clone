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
