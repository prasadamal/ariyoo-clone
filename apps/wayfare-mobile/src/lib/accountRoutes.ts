/**
 * Which screens open for someone who isn't signed in: signing in itself, and the links other people
 * send (a shared journey, a live location, an invite). Every other screen is the journal, which needs
 * an account, so a link or shortcut to one ends at sign-in. Pure, tested in __tests__/account-routes.test.ts.
 */
const OPEN_TO_ALL = new Set([
  '', 'index', 'onboarding', 'login', 'register', 'forgot-password', 'reset-password', 'auth-callback', '+not-found', '_sitemap',
  'share', 'live', 'invite',
  'quick', // sends people on by itself (app/quick/[action].tsx)
  'guidelines', 'feedback',
]);

export function needsAccount(firstSegment: string | undefined): boolean {
  return !OPEN_TO_ALL.has(firstSegment ?? '');
}
