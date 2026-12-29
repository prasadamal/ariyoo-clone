import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/** The address of one of Wayfare's screens for a link from outside (an email, Google): wayfare://login, or on the web its page. */
export function returnUrl(screen: 'login' | 'reset-password' | 'auth-callback'): string {
  if (Platform.OS === 'web') return `${globalThis.location?.origin ?? ''}${process.env.EXPO_PUBLIC_WEB_BASE_URL ?? ''}/${screen}`;
  return Linking.createURL(screen === 'auth-callback' ? screen : `/${screen}`);
}
