/**
 * "Continue with Apple" on iPhone: pure rules, tested in __tests__/apple-sign-in.test.ts;
 * appleSignIn.ts does the calls. Apple requires this button wherever Google sign-in is offered
 * (App Store guideline 4.8).
 */

/** Only iPhone shows the button (Android and the web preview have Google and guest only). */
export function showAppleButton(os: string, nativeAvailable: boolean): boolean {
  return os === 'ios' && nativeAvailable;
}

/** The name Apple shares, only the first time someone uses Apple with Wayfare. Null when none. */
export function appleDisplayName(fullName: { givenName?: string | null; familyName?: string | null } | null | undefined): string | null {
  if (!fullName) return null;
  const name = [fullName.givenName, fullName.familyName]
    .map(p => (p ?? '').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 60);
  return name.length >= 2 ? name : null;
}

/**
 * Use Apple's name for the profile only for an account made just now: an existing account (for
 * example one first made with Google and the same email) keeps the name its owner chose.
 */
export function isNewAccount(createdAt: string | undefined, now: number, windowMs = 2 * 60_000): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && now - t >= -windowMs && now - t <= windowMs;
}

/** Apple's sheet: closed by the person, or failed (shown as an error). */
export function appleErrorKind(error: unknown): 'cancelled' | 'error' {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'ERR_REQUEST_CANCELED' ? 'cancelled' : 'error';
}

/**
 * Deleting an account that signs in with Apple: on iPhone, Apple's sign-in is revoked first (one
 * Face ID tap gives the server a fresh code). Android can't ask Apple; the account is still deleted.
 */
export function needsAppleRevoke(os: string, providers: unknown): boolean {
  return os === 'ios' && Array.isArray(providers) && providers.includes('apple');
}
