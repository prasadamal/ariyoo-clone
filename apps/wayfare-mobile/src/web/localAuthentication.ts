/**
 * "Lock with Face ID or fingerprint" in a browser: takes the place of expo-local-authentication there (metro.config.js).
 * The browser's own check is used (a passkey that stays on this device). Turning the lock on makes the passkey; opening
 * Wayfare asks for it. Like the lock in the phone app it keeps eyes off the journal; it doesn't encrypt anything.
 */
export enum SecurityLevel {
  NONE = 0,
  SECRET = 1,
  BIOMETRIC_WEAK = 2,
  BIOMETRIC_STRONG = 3,
}
export type LocalAuthenticationOptions = { promptMessage?: string; cancelLabel?: string; disableDeviceFallback?: boolean };

const KEY = 'wayfare_lock_passkey_v1';
const fresh = () => crypto.getRandomValues(new Uint8Array(32));
const toText = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const toBytes = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export async function getEnrolledLevelAsync(): Promise<SecurityLevel> {
  if (typeof PublicKeyCredential === 'undefined') return SecurityLevel.NONE;
  return (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) ? SecurityLevel.BIOMETRIC_STRONG : SecurityLevel.NONE;
}

/** The byte with "it's really them": bit 0 someone was there, bit 2 the phone checked who. */
const verified = (data: ArrayBuffer) => (new Uint8Array(data)[32] & 0b101) === 0b101;

async function makePasskey(): Promise<boolean> {
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: fresh(),
      rp: { name: 'Wayfare' },
      user: { id: fresh(), name: 'Wayfare lock', displayName: 'Wayfare lock' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!made) return false;
  localStorage.setItem(KEY, toText(made.rawId));
  return true;
}

export async function authenticateAsync(_options: LocalAuthenticationOptions = {}): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const known = localStorage.getItem(KEY);
    if (!known) return (await makePasskey()) ? { success: true } : { success: false, error: 'not_enrolled' };
    const shown = (await navigator.credentials.get({
      publicKey: { challenge: fresh(), allowCredentials: [{ type: 'public-key', id: toBytes(known), transports: ['internal'] }], userVerification: 'required', timeout: 60_000 },
    })) as PublicKeyCredential | null;
    const ok = shown && verified((shown.response as AuthenticatorAssertionResponse).authenticatorData);
    return ok ? { success: true } : { success: false, error: 'authentication_failed' };
  } catch {
    return { success: false, error: 'user_cancel' };
  }
}
