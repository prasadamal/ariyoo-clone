/**
 * Where you are, in a browser: takes the place of expo-location there (metro.config.js).
 *
 * A route and a live link work as on the phone while Wayfare is on the screen, which stays lit for it. A web page gets no
 * position once it is left or the phone is locked; no browser allows that. Coming back, recording goes on by itself, and
 * the screens say so before the start (ONLY_WHILE_OPEN in src/lib/onTheWeb.ts).
 */
import type * as Native from 'expo-location';
import { DEVICE } from '../lib/device';
import { heightAboveSea } from '../lib/seaLevel';
import { nearestTown } from './towns';
import { isTaskDefined, taskFor } from './taskManager';

export enum Accuracy {
  Lowest = 1,
  Low = 2,
  Balanced = 3,
  High = 4,
  Highest = 5,
  BestForNavigation = 6,
}
export enum ActivityType {
  Other = 1,
  AutomotiveNavigation = 2,
  Fitness = 3,
  OtherNavigation = 4,
  Airborne = 5,
}

type Fix = Native.LocationObject;
const here = () => globalThis.navigator?.geolocation as Geolocation | undefined;

const toFix = (p: GeolocationPosition): Fix => ({
  // A computer guesses from its network: good enough to name a town, never as proof of having been there.
  mocked: DEVICE === 'computer',
  // Some browsers count from another start than the clock; "now" is right for a reading that just came in.
  timestamp: Math.abs(p.timestamp - Date.now()) < 10 * 60_000 ? p.timestamp : Date.now(),
  coords: {
    latitude: p.coords.latitude,
    longitude: p.coords.longitude,
    // Above the sea in every browser: on Android a browser passes on the phone's own height, which counts from its globe.
    altitude: heightAboveSea(p.coords, /Android/.test(navigator.userAgent) ? 'android' : 'web'),
    accuracy: p.coords.accuracy,
    altitudeAccuracy: p.coords.altitudeAccuracy,
    heading: p.coords.heading,
    speed: p.coords.speed,
  },
});

const why = (e: GeolocationPositionError) =>
  new Error(e.code === 1 ? 'Wayfare isn’t allowed to use your location. Allow it for this website in your browser’s settings, then try again.' : 'Couldn’t find where you are. Try again near a window or outside.');

let last: Fix | null = null;
const once = (options: PositionOptions) =>
  new Promise<Fix>((resolve, reject) => {
    const geo = here();
    if (!geo) return reject(new Error('This browser can’t tell where you are.'));
    geo.getCurrentPosition(p => resolve((last = toFix(p))), e => reject(why(e)), options);
  });

async function state(): Promise<PermissionState> {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return 'prompt';
  }
}
const answer = (granted: boolean, canAskAgain: boolean) => ({ status: (granted ? 'granted' : canAskAgain ? 'undetermined' : 'denied') as Native.PermissionStatus, granted, canAskAgain, expires: 'never' as const });

export async function getForegroundPermissionsAsync() {
  const now = await state();
  return answer(now === 'granted' || last !== null, now !== 'denied');
}

/** A browser asks when a position is read, so one is read. A place without reception still counts as allowed. */
export async function requestForegroundPermissionsAsync() {
  if (!here()) return answer(false, false);
  if ((await state()) === 'granted') return answer(true, true);
  return new Promise<ReturnType<typeof answer>>(resolve =>
    here()!.getCurrentPosition(
      p => {
        last = toFix(p);
        resolve(answer(true, true));
      },
      e => resolve(answer(e.code !== 1, e.code !== 1)),
      { maximumAge: 60_000, timeout: 20_000 }
    )
  );
}

export const hasServicesEnabledAsync = async () => Boolean(here());

export const getCurrentPositionAsync = ({ accuracy = Accuracy.Balanced }: { accuracy?: Accuracy } = {}) =>
  once({ enableHighAccuracy: accuracy >= Accuracy.High, maximumAge: accuracy >= Accuracy.High ? 0 : 30_000, timeout: 20_000 });

export async function getLastKnownPositionAsync(options: { maxAge?: number } = {}): Promise<Fix | null> {
  return last && (options.maxAge == null || Date.now() - last.timestamp <= options.maxAge) ? last : null;
}

/** Town, state and country from a list that comes with Wayfare: works without signal, and no point is sent anywhere. */
export async function reverseGeocodeAsync(point: { latitude: number; longitude: number }) {
  const town = await nearestTown(point.latitude, point.longitude);
  return town ? [{ city: town.name, region: town.region, isoCountryCode: town.country, name: null, district: null, subregion: null }] : [];
}

type Update = { accuracy?: Accuracy; timeInterval?: number; distanceInterval?: number };
let watching: { task: string; id: number; options: Update; sent: Fix | null } | null = null;
let awake: { release: () => Promise<void> } | null = null;

const metres = (a: Fix, b: Fix) => {
  const rad = Math.PI / 180;
  const x = (b.coords.longitude - a.coords.longitude) * rad * Math.cos(((a.coords.latitude + b.coords.latitude) / 2) * rad);
  const y = (b.coords.latitude - a.coords.latitude) * rad;
  return Math.hypot(x, y) * 6_371_000;
};

/** As the phone does it: a new position after so much time, once it is far enough from the last. */
const due = (fix: Fix, sent: Fix | null, o: Update) => !sent || (fix.timestamp - sent.timestamp >= (o.timeInterval ?? 0) && metres(sent, fix) >= (o.distanceInterval ?? 0));

async function keepAwake() {
  if (!watching || awake || document.visibilityState !== 'visible') return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    // Stopped while the browser was still answering.
    if (!watching) return void lock.release();
    awake = lock;
    lock.addEventListener('release', () => {
      if (awake === lock) awake = null;
    });
  } catch {
    // An older browser, or a phone that saves its battery: it records until the screen goes dark.
  }
}

function watch() {
  const geo = here();
  if (!geo || !watching) return;
  const mine = watching;
  mine.id = geo.watchPosition(
    p => {
      const fix = toFix(p);
      last = fix;
      if (watching !== mine || !due(fix, mine.sent, mine.options)) return;
      mine.sent = fix;
      void taskFor(mine.task)?.({ data: { locations: [fix] }, error: null, executionInfo: { eventId: String(fix.timestamp), taskName: mine.task } });
    },
    () => undefined,
    { enableHighAccuracy: (mine.options.accuracy ?? Accuracy.Balanced) >= Accuracy.High, maximumAge: 5_000 }
  );
  void keepAwake();
}

if (typeof document !== 'undefined') {
  // Safari ends both the readings and the lit screen when the page is left: started again on the way back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !watching) return;
    here()?.clearWatch(watching.id);
    watch();
  });
}

export async function startLocationUpdatesAsync(task: string, options: Update = {}): Promise<void> {
  if (!isTaskDefined(task)) throw new Error('Recording isn’t ready yet. Try again.');
  const sent = watching?.sent ?? null;
  if (watching) here()?.clearWatch(watching.id);
  watching = { task, id: -1, options, sent };
  watch();
}

export async function stopLocationUpdatesAsync(_task: string): Promise<void> {
  if (watching) here()?.clearWatch(watching.id);
  watching = null;
  // Not waited for: nothing may keep "Stop sharing" from stopping.
  void awake?.release().catch(() => undefined);
  awake = null;
}

export const hasStartedLocationUpdatesAsync = async (task: string) => watching?.task === task;
