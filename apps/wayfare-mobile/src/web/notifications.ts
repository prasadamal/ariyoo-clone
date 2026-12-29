/**
 * Reminders in a browser: takes the place of expo-notifications there (metro.config.js).
 *
 * A website can only remind while it is open: no browser wakes a closed page at a set time. So the check-in timer works
 * while Wayfare is open, and one that ran out while it was closed shows at the next start. The daily and the packing
 * reminder go to the phone's own calendar instead, which rings by itself (src/lib/webReminders.ts).
 * On an iPhone, notifications exist only for Wayfare on the Home Screen, and anywhere they can be refused. So a reminder
 * also shows in Wayfare itself, with a sound: nobody is told "allow notifications" where a browser has none to allow.
 */
import type * as Native from 'expo-notifications';
import { showDialog } from './dialog';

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
export const getPermissionsAsync = async () => answer(has() ? Notification.permission : 'granted');
/** Asks the browser too, but no isn't the end of it: the reminder shows in Wayfare. */
export async function requestPermissionsAsync() {
  // Not waited for: Wayfare rings by itself while it is open, so an unanswered question must not keep the timer from starting.
  if (has() && Notification.permission === 'default') void Promise.resolve(Notification.requestPermission()).catch(() => undefined);
  return answer('granted');
}

export const setNotificationHandler = (_handler: unknown) => undefined;
export const setNotificationChannelAsync = async (_id: string, _channel: object) => null;
export const deleteNotificationChannelAsync = async (_id: string) => undefined;

// ---- In Wayfare itself
let sound: AudioContext | undefined;
/** A browser plays a sound only in a page that made one at a tap, such as the tap that sets the timer. */
function allowSound() {
  try {
    sound ??= new AudioContext();
    void sound.resume().then(() => sound?.suspend(), () => undefined);
  } catch {
    // Without a sound, then.
  }
}
function ring() {
  navigator.vibrate?.([400, 200, 400, 200, 400]);
  const at = sound;
  if (!at) return;
  void at.resume().then(() => {
    for (const [i, pitch] of [880, 1175, 880, 1175].entries()) {
      const tone = at.createOscillator();
      const volume = at.createGain();
      const from = at.currentTime + i * 0.35;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, from);
      volume.gain.exponentialRampToValueAtTime(0.4, from + 0.03);
      volume.gain.exponentialRampToValueAtTime(0.0001, from + 0.3);
      tone.connect(volume).connect(at.destination);
      tone.start(from);
      tone.stop(from + 0.32);
    }
    setTimeout(() => void at.suspend().catch(() => undefined), 2000);
  }, () => undefined);
}
const listeners = new Set<(response: Response) => void>();
const tapped = (identifier: string, url: unknown) => {
  const request = { identifier, content: { data: { url } } };
  for (const listener of listeners) listener({ notification: { date: Date.now(), request }, actionIdentifier: 'default' } as unknown as Response);
};

async function show(reminder: Kept) {
  const { identifier, content } = reminder;
  const url = content.data?.url;
  const open = typeof url === 'string' && !location.pathname.startsWith(`${BASE}${url}`);
  ring();
  void showDialog(content.title ?? 'Wayfare', content.body ?? undefined, open ? [{ text: 'Not now', style: 'cancel' }, { text: 'Open' }] : [{ text: 'OK' }], true).then(which => {
    if (open && which === 1) tapped(identifier, url);
  });
  // Looking at something else: the phone's own notification as well, where it is allowed.
  if (document.visibilityState === 'visible' || !has() || Notification.permission !== 'granted') return;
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
  allowSound();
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
export function addNotificationResponseReceivedListener(listener: (response: Response) => void) {
  listeners.add(listener);
  return { remove: () => void listeners.delete(listener) };
}

if (typeof document !== 'undefined') {
  setTimeout(arrange, 3000);
  // The phone's own notification was tapped while Wayfare is open somewhere: the offline helper brings it to the front and
  // says which one.
  navigator.serviceWorker?.addEventListener('message', event => {
    if (event.data?.wayfare === 'notification') tapped(String(event.data.id), event.data.url);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') arrange();
  });
}
