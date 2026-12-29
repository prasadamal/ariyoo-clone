import { toDayString } from './format';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { RUNNING_VERSION } from '../config';
import { uuid } from './id';
import { supabase } from './supabase';
import { consentFromStored, crashReportsOn, enqueue, isRateLimited, scrubDetail, sendable, shouldCount, type QueuedEvent, type UsageConsent, type UsageEvent } from './telemetryRules';

/**
 * Anonymous usage counts and crash reports, sent to Wayfare's own database (no third parties).
 * Never content: just event names like "moment_added", the app version and a random device id.
 * Usage counts wait for a yes when asked once ("Help improve Wayfare?"). Crash reports (error
 * messages with personal details removed) are on unless turned off. Both have a switch in Settings.
 */
const ENABLED_KEY = 'wayfare_telemetry_enabled_v1';
const CRASH_KEY = 'wayfare_crash_reports_v1';
const DEVICE_KEY = 'wayfare_device_id_v1';
const QUEUE_KEY = 'wayfare_telemetry_queue_v1';
const OPEN_DAY_KEY = 'wayfare_telemetry_open_day_v1';

let choiceCache: UsageConsent | undefined;
let crashCache: boolean | undefined;
let flushing = false;

/**
 * Counts come only from real phones and from the web version at its own address: a browser preview and emulators
 * (the automatic release checks, development) would mix test taps with real people's numbers.
 */
const testDevice = Platform.OS === 'web' ? globalThis.location?.hostname !== 'ariyoo.app' : Device.isDevice === false;

/** The person's answer: 'on', 'off', or null when they haven't been asked yet (nothing is sent). */
export async function telemetryChoice(): Promise<UsageConsent> {
  if (choiceCache === undefined) choiceCache = consentFromStored(await AsyncStorage.getItem(ENABLED_KEY).catch(() => null));
  return choiceCache;
}

export async function telemetryEnabled() {
  return (await telemetryChoice()) === 'on';
}

/** Ask "Help improve Wayfare?" once, on a real phone, until it's answered. */
export async function needsUsageConsent() {
  return !testDevice && (await telemetryChoice()) === null;
}

/** Drops waiting reports of one kind (when its switch is turned off). */
async function dropQueued(kind: QueuedEvent['kind']) {
  const raw = await AsyncStorage.getItem(QUEUE_KEY).catch(() => null);
  if (!raw) return;
  try {
    const queue: QueuedEvent[] = JSON.parse(raw);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue.filter(q => q.kind !== kind)));
  } catch {
    await AsyncStorage.removeItem(QUEUE_KEY).catch(() => undefined);
  }
}

/** Usage counts: the answer to "Help improve Wayfare?" or the Settings switch. */
export async function setTelemetryEnabled(on: boolean) {
  choiceCache = on ? 'on' : 'off';
  await AsyncStorage.setItem(ENABLED_KEY, on ? 'on' : 'off');
  if (!on) await dropQueued('event');
}

/** Crash reports: on unless the person turned them off (see crashReportsOn). */
export async function crashReportsEnabled() {
  if (crashCache === undefined) {
    const [crash, usage] = await Promise.all([
      AsyncStorage.getItem(CRASH_KEY).catch(() => null),
      AsyncStorage.getItem(ENABLED_KEY).catch(() => null),
    ]);
    crashCache = crashReportsOn(crash, usage);
  }
  return crashCache;
}

export async function setCrashReportsEnabled(on: boolean) {
  crashCache = on;
  await AsyncStorage.setItem(CRASH_KEY, on ? 'on' : 'off');
  if (!on) await dropQueued('error');
}

/** The new question says crash reports stay on, so answering it keeps them on unless already decided. */
export async function keepCrashReportsUnlessDecided() {
  const crash = await AsyncStorage.getItem(CRASH_KEY).catch(() => null);
  if (crash !== 'on' && crash !== 'off') await setCrashReportsEnabled(true);
}

export async function deviceId() {
  let id = await AsyncStorage.getItem(DEVICE_KEY).catch(() => null);
  if (!id) {
    id = uuid();
    await AsyncStorage.setItem(DEVICE_KEY, id).catch(() => undefined);
  }
  return id;
}

async function push(e: QueuedEvent) {
  // The browser preview is only used for testing: its counts would mix with real phones' numbers.
  if (testDevice) return;
  if (!(await (e.kind === 'error' ? crashReportsEnabled() : telemetryEnabled()))) return;
  const raw = await AsyncStorage.getItem(QUEUE_KEY).catch(() => null);
  let queue: QueuedEvent[] = [];
  try {
    queue = raw ? JSON.parse(raw) : [];
  } catch {
    queue = [];
  }
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(enqueue(queue, e))).catch(() => undefined);
  void flushTelemetry();
}

/** Counts one use of a feature (no content, ever). */
export async function track(name: UsageEvent) {
  try {
    const today = toDayString(new Date()); // "once a day" by the phone's own calendar
    if (name === 'app_open') {
      const last = await AsyncStorage.getItem(OPEN_DAY_KEY).catch(() => null);
      if (!shouldCount(name, last, today)) return;
      await AsyncStorage.setItem(OPEN_DAY_KEY, today).catch(() => undefined);
    }
    await push({ kind: 'event', name, detail: null, at: new Date().toISOString() });
  } catch {
    // never let reporting break the app
  }
}

/** Records a JavaScript error (scrubbed of personal details) to fix it later. */
export async function reportError(error: unknown, where = 'app') {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    const detail = scrubDetail(`${where}: ${e.message}\n${(e.stack ?? '').split('\n').slice(0, 8).join('\n')}`);
    await push({ kind: 'error', name: (e.name || 'Error').slice(0, 80), detail, at: new Date().toISOString() });
  } catch {
    // never let reporting break the app
  }
}

/** Sends whatever is waiting. Keeps it for later if offline or the server says no. */
export async function flushTelemetry() {
  if (flushing || !supabase || testDevice) return;
  flushing = true;
  try {
    const [usageOn, crashOn] = await Promise.all([telemetryEnabled(), crashReportsEnabled()]);
    if (!usageOn && !crashOn) return;
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const all: QueuedEvent[] = raw ? JSON.parse(raw) : [];
    const queue = sendable(all, usageOn, crashOn);
    if (!queue.length) return;
    const device = await deviceId();
    const rows = queue.map(q => ({ device_id: device, kind: q.kind, name: q.name, detail: q.detail, app_version: RUNNING_VERSION.slice(0, 20), platform: Platform.OS }));
    const { error } = await supabase.from('app_events').insert(rows);
    // Sent, or refused for sending too much (retrying would only be refused again): drop these.
    if (!error || isRateLimited(error.message)) {
      const now = await AsyncStorage.getItem(QUEUE_KEY);
      const left: QueuedEvent[] = now ? JSON.parse(now) : [];
      // Remove only what was just sent: anything queued meanwhile, or of a kind whose switch is off, stays.
      const pending = queue.map(q => JSON.stringify(q));
      const rest = left.filter(q => {
        const i = pending.indexOf(JSON.stringify(q));
        if (i < 0) return true;
        pending.splice(i, 1);
        return false;
      });
      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(rest));
    }
  } catch {
    // offline: try again next time
  } finally {
    flushing = false;
  }
}

/** Sends feedback from the Settings box. Throws a friendly message on failure (the text stays). */
export async function sendFeedback(message: string, contact: string) {
  if (!supabase) throw new Error('Feedback needs the internet. Try again when you are online.');
  const { error } = await supabase.from('app_feedback').insert({
    device_id: await deviceId(),
    message: message.trim().slice(0, 4000),
    contact: contact.trim().slice(0, 200) || null,
    app_version: RUNNING_VERSION.slice(0, 20),
    platform: Platform.OS,
  });
  if (error && isRateLimited(error.message)) throw new Error('You’ve sent a lot of feedback in the last hour. Please try again later.');
  if (error) throw new Error('Could not send. Check your connection and try again.');
}

/** Catches errors nobody else caught, reports them, then lets the app handle them as before. */
export function installGlobalErrorReporting() {
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
  const utils = g.ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => {
    // In a browser a part of Wayfare that is loaded later (what draws the share pictures) is asked for first and fetched after
    // this answer: nothing went wrong yet.
    if (Platform.OS === 'web' && e instanceof Error && e.message.startsWith('Requiring unknown module')) throw e;
    if (!fatal) {
      void reportError(e, 'uncaught');
      previous(e, fatal);
      return;
    }
    // A fatal error closes the app: give the report up to a second to be saved first. It is sent the
    // next time the app opens.
    let done = false;
    const carryOn = () => {
      if (done) return;
      done = true;
      previous(e, fatal);
    };
    setTimeout(carryOn, 1000);
    reportError(e, 'fatal').then(carryOn, carryOn);
  });
}
