/**
 * Reminders in a browser: takes the place of expo-notifications there (metro.config.js).
 *
 * A website can only remind while it is open: no browser wakes a closed page at a set time. So the check-in timer works
 * while Wayfare is open, and one that ran out while it was closed shows at the next start. The daily and the packing
 * reminder go to the phone's own calendar instead, which rings by itself (src/lib/webReminders.ts).
 * On an iPhone, notifications exist only for Wayfare on the Home Screen.
 */
import type * as Native from 'expo-notifications';

const KEY = 'wayfare_web_reminders_v1';
const BASE = process.env.EXPO_PUBLIC_WEB_BASE_URL ?? '';
/** One that ran out while Wayfare was closed is still worth showing for this long. */
const LATE_MS = 24 * 3600_000;

export enum AndroidImportance {
  DEFAULT = 5,
  HIGH = 6,
  MAX = 7,
}
export enum SchedulableTriggerInputTypes {
  DATE = 'date',
  DAILY = 'daily',
}

type Content = { title?: string | null; body?: string | null; data?: Record<string, unknown> };
type Kept = { identifier: string; content: Content; at: number };
type Trigger = { type: string; date?: Date | number; hour?: number; minute?: number };

const read = (): Kept[] => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
const write = (list: Kept[]) => localStorage.setItem(KEY, JSON.stringify(list));

const has = () => typeof Notification !== 'undefined';
const answer = (state: NotificationPermission) => ({ status: state === 'default' ? 'undetermined' : state, granted: state === 'granted', canAskAgain: state === 'default', expires: 'never' as const });
export const getPermissionsAsync = async () => answer(has() ? Notification.permission : 'denied');
export async function requestPermissionsAsync() {
  if (!has()) return answer('denied');
  return answer(Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission);
}

export const setNotificationHandler = (_handler: unknown) => undefined;
export const setNotificationChannelAsync = async (_id: string, _channel: object) => null;
export const deleteNotificationChannelAsync = async (_id: string) => undefined;

async function show({ identifier, content }: Kept) {
  if (!has() || Notification.permission !== 'granted') return;
  const options = { body: content.body ?? undefined, tag: identifier, data: content.data, icon: `${BASE}/icons/icon-192.png`, badge: `${BASE}/icons/favicon-48.png` };
  const helper = await navigator.serviceWorker?.getRegistration(`${BASE}/`);
  if (helper) return helper.showNotification(content.title ?? 'Wayfare', options);
  new Notification(content.title ?? 'Wayfare', options);
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Shows what is due and waits for the next one. A slept-through timer runs as soon as the page wakes. */
function arrange() {
  clearTimeout(timer);
  const now = Date.now();
  const list = read();
  const due = list.filter(k => k.at <= now);
  if (due.length) {
    write(list.filter(k => k.at > now));
    for (const k of due) if (now - k.at < LATE_MS) void show(k).catch(() => undefined);
  }
  const next = Math.min(...list.filter(k => k.at > now).map(k => k.at));
  // Longer than 24 days doesn't fit a browser's timer; look again every hour at the latest.
  if (Number.isFinite(next)) timer = setTimeout(arrange, Math.min(next - now + 250, 3600_000));
}

export async function scheduleNotificationAsync(request: { identifier?: string; content: Content; trigger: Trigger | null }): Promise<string> {
  const identifier = request.identifier ?? crypto.randomUUID();
  if (request.trigger?.type === SchedulableTriggerInputTypes.DAILY) throw new Error('A website can’t remind you every day. Add it to your calendar instead.');
  const at = request.trigger?.date == null ? Date.now() : new Date(request.trigger.date).getTime();
  write([...read().filter(k => k.identifier !== identifier), { identifier, content: { title: request.content.title, body: request.content.body, data: request.content.data }, at }]);
  arrange();
  return identifier;
}
export async function cancelScheduledNotificationAsync(identifier: string) {
  write(read().filter(k => k.identifier !== identifier));
  arrange();
}
export const getAllScheduledNotificationsAsync = async () => read();

/** The number on Wayfare's icon (Home Screen). */
export async function setBadgeCountAsync(count: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  await (count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.());
  return true;
}

export const getExpoPushTokenAsync = async (_options?: object): Promise<{ data: string }> => {
  throw new Error('Push needs the app');
};

type Response = Native.NotificationResponse;
export const getLastNotificationResponse = (): Response | null => null;
/** A reminder tapped while Wayfare is open somewhere: the offline helper brings it to the front and says which. */
export function addNotificationResponseReceivedListener(listener: (response: Response) => void) {
  const heard = (event: MessageEvent) => {
    if (event.data?.wayfare !== 'notification') return;
    const request = { identifier: String(event.data.id), content: { data: { url: event.data.url } } };
    listener({ notification: { date: Date.now(), request }, actionIdentifier: 'default' } as unknown as Response);
  };
  navigator.serviceWorker?.addEventListener('message', heard);
  return { remove: () => navigator.serviceWorker?.removeEventListener('message', heard) };
}

if (typeof document !== 'undefined') {
  setTimeout(arrange, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') arrange();
  });
}
