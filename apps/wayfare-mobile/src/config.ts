import Constants from 'expo-constants';
import { envValue, isUsableSupabaseConfig } from './lib/envValue';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;

export const supabaseUrl = envValue(process.env.EXPO_PUBLIC_SUPABASE_URL) ?? envValue(extra.supabaseUrl) ?? '';
export const supabaseAnonKey =
  envValue(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) ?? envValue(extra.supabaseAnonKey) ?? '';

export const isSupabaseConfigured = isUsableSupabaseConfig(supabaseUrl, supabaseAnonKey);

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

export const PRIVACY_URL = `${SITE_BASE}/wayfare/privacy/`;
export const TERMS_URL = `${SITE_BASE}/wayfare/terms/`;
export const DELETE_ACCOUNT_URL = `${SITE_BASE}/wayfare/delete-account/`;
export const SUPPORT_EMAIL = 'support@ariyoo.app';

export const APP_VERSION = Constants.expoConfig?.version ?? '0.9.0';

