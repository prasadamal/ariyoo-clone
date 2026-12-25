import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { envValue, isUsableSupabaseConfig } from './lib/envValue';
import { versionLabel } from './lib/otaRules';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;

export const supabaseUrl = envValue(process.env.EXPO_PUBLIC_SUPABASE_URL) ?? envValue(extra.supabaseUrl) ?? '';
export const supabaseAnonKey =
  envValue(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) ?? envValue(extra.supabaseAnonKey) ?? '';

export const isSupabaseConfigured = isUsableSupabaseConfig(supabaseUrl, supabaseAnonKey);

/**
 * The Google OAuth web client ID that Supabase's Google provider uses. Set, Android shows Google's own
 * sign-in sheet (no browser); unset, "Continue with Google" opens a browser. store/GOOGLE_SIGN_IN.md.
 */
export const googleWebClientId = envValue(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);

/** Wayfare's policies and the pages it shares live on the Ariyoo website. */
export const SITE_BASE = 'https://ariyoo.app';
const PAGES_BASE = `${SITE_BASE}/wayfare`;

/** Public read-only trip page (on ariyoo.app). */
export function getShareBaseUrl() {
  return envValue(process.env.EXPO_PUBLIC_WAYFARE_SHARE_BASE) ?? `${PAGES_BASE}/share/`;
}

/** Public live-location viewer for trusted contacts (on ariyoo.app). */
export function getLiveShareBaseUrl() {
  return envValue(process.env.EXPO_PUBLIC_WAYFARE_LIVE_BASE) ?? `${PAGES_BASE}/live/`;
}

/** A journey's story page for family and friends (no app needed). */
export function storyLinkUrl(shareId: string) {
  return `${PAGES_BASE}/story/?s=${encodeURIComponent(shareId)}`;
}

/** Page a crew invite link opens; it hands the invite to the app (wayfare://invite/<token>). */
export function inviteLinkUrl(token: string) {
  return `${PAGES_BASE}/invite/?t=${encodeURIComponent(token)}`;
}

/**
 * Where Google sends people back after signing in in the browser; it hands Google's answer to the app
 * (apps/corporate-web/wayfare/google/). It must be an authorized redirect URI of googleWebClientId in
 * Google Cloud, exactly as written here (store/GOOGLE_SIGN_IN.md).
 */
export const GOOGLE_RETURN_PAGE = `${PAGES_BASE}/google/`;

export const PRIVACY_URL = `${SITE_BASE}/wayfare/privacy/`;
export const TERMS_URL = `${SITE_BASE}/wayfare/terms/`;
export const DELETE_ACCOUNT_URL = `${SITE_BASE}/wayfare/delete-account/`;
export const SUPPORT_EMAIL = 'support@ariyoo.app';
/** Wayfare's Google Play page (Settings → Rate Wayfare). */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.ariyoo.wayfare';
/** Wayfare's number in App Store Connect (App Information → Apple ID). Empty until it exists: iPhones then show no "Rate Wayfare". */
export const APP_STORE_ID = '';

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

/** APP_VERSION plus the fix it runs, if one was downloaded ("0.9.0+1a2b3c4d"): Settings and reports. */
export const RUNNING_VERSION = versionLabel(APP_VERSION, {
  isEnabled: Updates.isEnabled,
  isEmbeddedLaunch: Updates.isEmbeddedLaunch,
  updateId: Updates.updateId,
});

