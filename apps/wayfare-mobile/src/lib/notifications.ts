import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { registerPushToken, removePushToken } from '../social/notifications';
import { CREW_ENABLED, SOCIAL_ENABLED } from './features';
import { firstOpening } from './openedNotification';
import { askForWebPush, endWebPush, webPushAddress, webPushState } from './webPush';

const PUSH_PREF_KEY = 'wayfare_push_pref_v1';
const PUSH_TOKEN_KEY = 'wayfare_push_token_v1';

export type PushPreference = 'on' | 'off' | 'unset';

let configured = false;

export function configureNotifications() {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    // Chat only exists with crew or social on; otherwise no "Messages" category in Android's settings
    // (and an older install's empty one is removed).
    if (CREW_ENABLED || SOCIAL_ENABLED) {
      Notifications.setNotificationChannelAsync('messages', {
        name: 'Messages',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 200, 120, 200],
      }).catch(() => undefined);
    } else {
      Notifications.deleteNotificationChannelAsync('messages').catch(() => undefined);
    }
    Notifications.setNotificationChannelAsync('social', {
      name: 'Reminders', // packing nudges and the diary reminder (social is off); Android lets a channel be renamed
      importance: Notifications.AndroidImportance.DEFAULT,
    }).catch(() => undefined);
    // The owner's own messages (edge function "announce"): a category of its own in Android's settings.
    Notifications.setNotificationChannelAsync('news', {
      name: 'News from Wayfare',
      importance: Notifications.AndroidImportance.DEFAULT,
    }).catch(() => undefined);
    Notifications.setNotificationChannelAsync('safety', {
      name: 'Safety check-ins',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400],
      bypassDnd: true,
    }).catch(() => undefined);
  }
}

export async function getPushPreference(): Promise<PushPreference> {
  const v = await AsyncStorage.getItem(PUSH_PREF_KEY);
  return v === 'on' || v === 'off' ? v : 'unset';
}

function easProjectId(): string | null {
  const id =
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!id || id.startsWith('00000000-')) return null;
  return id;
}

const ON = 'You’ll hear from Wayfare when it matters.';
const LATER = 'Saved. Wayfare finishes setting it up the next time it opens with a connection.';

/**
 * Whether this device can get messages from a server: 'yes', 'home-screen-first' (an iPhone in Safari), 'blocked'
 * (refused in the browser's settings; a phone says so when it is switched on) or 'no'.
 */
export function pushPossible(): 'yes' | 'home-screen-first' | 'blocked' | 'no' {
  if (Platform.OS !== 'web') return 'yes';
  const state = webPushState();
  return state === 'possible' ? 'yes' : state === 'none' ? 'no' : state;
}

/** The same in a browser, through its own push service. */
async function enableInBrowser(): Promise<{ ok: boolean; message: string }> {
  if (pushPossible() !== 'yes' || !(await askForWebPush())) {
    await AsyncStorage.setItem(PUSH_PREF_KEY, 'off');
    return { ok: false, message: 'Notifications are off for Wayfare in your browser’s settings.' };
  }
  let address: string;
  try {
    address = await webPushAddress();
  } catch {
    await AsyncStorage.setItem(PUSH_PREF_KEY, 'on');
    return { ok: true, message: LATER };
  }
  await registerPushToken(address, 'web');
  await AsyncStorage.multiSet([[PUSH_PREF_KEY, 'on'], [PUSH_TOKEN_KEY, address]]);
  return { ok: true, message: ON };
}

/** Asks for permission and registers this device for push. Returns a user-facing status. */
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  configureNotifications();
  if (Platform.OS === 'web') return enableInBrowser();
  if (!Device.isDevice) return { ok: false, message: 'Push notifications need a physical device.' };
  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) {
    await AsyncStorage.setItem(PUSH_PREF_KEY, 'off');
    return { ok: false, message: 'Notifications are off for Wayfare in your device settings.' };
  }
  const projectId = easProjectId();
  if (!projectId) {
    await AsyncStorage.setItem(PUSH_PREF_KEY, 'on');
    return { ok: true, message: 'Local reminders are on. Remote push activates once this build has an EAS project id.' };
  }
  let token: string;
  try {
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    // Offline, or the build has no push credentials (Android needs google-services.json).
    await AsyncStorage.setItem(PUSH_PREF_KEY, 'on');
    return { ok: true, message: LATER };
  }
  await registerPushToken(token, Platform.OS);
  await AsyncStorage.multiSet([
    [PUSH_PREF_KEY, 'on'],
    [PUSH_TOKEN_KEY, token],
  ]);
  return { ok: true, message: ON };
}

export async function disablePush() {
  await AsyncStorage.setItem(PUSH_PREF_KEY, 'off');
  await endWebPush().catch(() => undefined);
  await tellServerItsOff();
}

/** Without a signal the token stays noted, and the server hears of it the next time Wayfare opens. */
async function tellServerItsOff() {
  const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  if (!token) return;
  try {
    await removePushToken(token);
    await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
  } catch {
    // next time
  }
}

/** Re-registers on sign-in (tokens can rotate, or the device may have switched accounts). */
export async function refreshPushRegistration() {
  const chosen = await getPushPreference();
  if (chosen === 'off') return tellServerItsOff();
  if (chosen !== 'on') return;
  // A browser asks only at a tap: without its permission there is nothing to register anew.
  if (Platform.OS === 'web' && Notification.permission !== 'granted') return;
  try {
    await enablePush();
  } catch {
    // offline or permission revoked; try again next launch
  }
}

/** Unregisters this device from the current account before sign-out, which it holds up for 5 seconds at most. */
export async function forgetPushToken() {
  const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  if (!token) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    removePushToken(token).catch(() => undefined),
    new Promise<void>(resolve => { timer = setTimeout(resolve, 5_000); }),
  ]);
  clearTimeout(timer);
}

export async function scheduleLocal(params: {
  title: string;
  body: string;
  at: Date;
  url?: string;
  channelId?: 'safety' | 'social' | 'messages';
}) {
  configureNotifications();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) {
    const req = await Notifications.requestPermissionsAsync();
    if (!req.granted) throw new Error('Allow notifications so Wayfare can remind you.');
  }
  return Notifications.scheduleNotificationAsync({
    content: {
      title: params.title,
      body: params.body,
      sound: 'default',
      data: params.url ? { url: params.url } : {},
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: params.at,
      channelId: params.channelId ?? 'social',
    },
  });
}

export async function cancelLocal(id: string | null | undefined) {
  if (id) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}

export async function setAppBadge(count: number) {
  await Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => undefined);
}

/**
 * Opens the screen a tapped notification points to (also on cold start), once for each notification.
 * `started`: the start page (app/index.tsx) has sent the person on. It asks for the next page each time
 * it is drawn, so a screen opened at the same moment would be replaced by Journeys.
 */
export function useNotificationRouting(started: boolean) {
  useEffect(() => {
    configureNotifications();
    if (!started) return;
    let live = true;
    const go = async (resp: Notifications.NotificationResponse | null) => {
      const url = resp?.notification.request.content.data?.url;
      if (!resp || typeof url !== 'string' || !url.startsWith('/')) return;
      if (!(await firstOpening(resp)) || !live) return;
      router.push(url as never);
    };
    try {
      void go(Notifications.getLastNotificationResponse());
    } catch {
      // no launch notification available
    }
    const sub = Notifications.addNotificationResponseReceivedListener(resp => void go(resp));
    return () => {
      live = false;
      sub.remove();
    };
  }, [started]);
}
