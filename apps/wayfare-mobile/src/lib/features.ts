// Product switches. Social features (public feed, travellers, chat, follows, place rooms) are built but
// switched off while Wayfare launches as a private travel journal. Turn them back on with
// EXPO_PUBLIC_WAYFARE_SOCIAL=1 in the build environment; nothing was deleted.
export const SOCIAL_ENABLED = process.env.EXPO_PUBLIC_WAYFARE_SOCIAL === '1';

// Crew (sharing a journey with other people, invite links, companions and splitting costs) is on hold
// for this version. Turn it back on with EXPO_PUBLIC_WAYFARE_CREW=1; nothing was deleted.
export const CREW_ENABLED = process.env.EXPO_PUBLIC_WAYFARE_CREW === '1';

// Trip Partners (people from a trip add their own moments, invited by username): on since Dec 29, 2026
// (server: 20261229130000_trip_partners_on.sql). EXPO_PUBLIC_WAYFARE_PARTNERS=0 switches it off in a build.
export const PARTNERS_ENABLED = process.env.EXPO_PUBLIC_WAYFARE_PARTNERS !== '0';

// Video clips in moments: recorded or picked from the gallery, kept on this phone only (never uploaded).
// EXPO_PUBLIC_WAYFARE_VIDEO=0 switches adding them off; clips added before stay and play. Android's share
// menu offers Wayfare for videos only in an app built with EXPO_PUBLIC_WAYFARE_VIDEO=1 (app.config.ts).
export const VIDEO_ENABLED = process.env.EXPO_PUBLIC_WAYFARE_VIDEO !== '0';

/** Screens that only exist for crew (invite links). */
export const CREW_ROUTES = new Set(['invite']);

/** First path segments of screens that only exist for the social side. */
export const SOCIAL_ROUTES = new Set(['discover', 'connect', 'inbox', 'post', 'user', 'follows', 'search', 'chat', 'join', 'board', 'place', 'guidelines', 'blocked']);

/** True when a route (as segments from useSegments) is a social screen that is switched off. */
export function isHiddenSocialRoute(segments: readonly string[]): boolean {
  const first = segments[0] === '(tabs)' ? segments[1] : segments[0];
  if (!first) return false;
  return (!SOCIAL_ENABLED && SOCIAL_ROUTES.has(first)) || (!CREW_ENABLED && CREW_ROUTES.has(first));
}
