/**
 * Notifications in a browser, also when Wayfare is closed (Web Push). On an iPhone they work for Wayfare on the Home
 * Screen, from iOS 16.4. public/sw.js shows them; the edge function "announce" sends them (supabase/functions/announce).
 * Only for News from Wayfare: reminders come from the phone's calendar (webReminders.ts).
 */
import { isStandalone } from './installApp.web';
import { supabase } from './supabase';
import type { WebPushState } from './webPush';

const possible = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function webPushState(): WebPushState {
  if (typeof window === 'undefined') return 'none';
  // iPadOS says "Macintosh"; its touch screen gives it away.
  const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (iPhone && !isStandalone()) return 'home-screen-first';
  if (!possible()) return 'none';
  return Notification.permission === 'denied' ? 'blocked' : 'possible';
}

export async function askForWebPush(): Promise<boolean> {
  return possible() && (await Notification.requestPermission()) === 'granted';
}

const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const toText = (bytes: ArrayBuffer | null | undefined) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes ?? new ArrayBuffer(0)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The offline helper, or an error when it doesn't get going (a private window, a full phone). */
const helper = (): Promise<ServiceWorkerRegistration> =>
  Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No offline helper')), 15_000))]);

export async function webPushAddress(): Promise<string> {
  if (!supabase) throw new Error('No server');
  const { data, error } = await supabase.functions.invoke<{ key: string }>('announce', { body: { action: 'key' } });
  if (error || !data?.key) throw error ?? new Error('No key');
  const push = (await helper()).pushManager;
  let signed = await push.getSubscription();
  // The server has another key now: sign up anew.
  if (signed && toText(signed.options.applicationServerKey) !== data.key) {
    await signed.unsubscribe();
    signed = null;
  }
  signed ??= await push.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(data.key) });
  const address = { e: signed.endpoint, p: toText(signed.getKey('p256dh')), a: toText(signed.getKey('auth')) };
  return `webpush:${toText(new TextEncoder().encode(JSON.stringify(address)).buffer as ArrayBuffer)}`;
}

export async function endWebPush(): Promise<void> {
  if (!possible()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
}
