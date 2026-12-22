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

/**
 * A journey's trip link for family and friends (no app needed). /wayfare/s/<id> gives chats like
 * WhatsApp the journey's own name and wide cover card (services/story-preview/vercel), then opens the
 * story page, /wayfare/story/?s=<id>, which older links still open directly.
 */
export function storyLinkUrl(shareId: string) {
  return `${PAGES_BASE}/s/${encodeURIComponent(shareId)}`;
}

/** Page a crew invite link opens; it hands the invite to the app (wayfare://invite/<token>). */
export function inviteLinkUrl(token: string) {
  return `${PAGES_BASE}/invite/?t=${encodeURIComponent(token)}`;
}

export const PRIVACY_URL = `${SITE_BASE}/wayfare/privacy/`;
export const TERMS_URL = `${SITE_BASE}/wayfare/terms/`;
export const DELETE_ACCOUNT_URL = `${SITE_BASE}/wayfare/delete-account/`;
export const SUPPORT_EMAIL = 'support@ariyoo.app';
/** Wayfare's Google Play page (Settings → Rate Wayfare). */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.ariyoo.wayfare';

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

/** APP_VERSION plus the fix it runs, if one was downloaded ("0.9.0+1a2b3c4d"): Settings and reports. */
export const RUNNING_VERSION = versionLabel(APP_VERSION, {
  isEnabled: Updates.isEnabled,
  isEmbeddedLaunch: Updates.isEmbeddedLaunch,
  updateId: Updates.updateId,
});

