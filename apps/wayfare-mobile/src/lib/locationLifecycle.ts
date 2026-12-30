/**
 * Order of the phone's location service changes for route recording and live location (they share
 * one OS service). Pure so the order can be tested without a phone; locationTask.ts supplies the IO.
 */

export type LocationIntent = { tripId: string | null; live: boolean };

/** Route recording or a live link wants the phone's location updates running. */
export function wantsLocationUpdates(intent: LocationIntent) {
  return !!intent.tripId || intent.live;
}

/** What the phone answers when Wayfare asks for the location (expo-location's permission response). */
export type LocationAnswer = {
  granted: boolean;
  canAskAgain?: boolean;
  android?: { accuracy?: string };
  ios?: { accuracy?: string | null };
};

/** Android and iPhones let people give an app only their approximate location, a kilometre or two off. */
export const onlyApproximate = (answer: LocationAnswer) =>
  answer.granted && (answer.android?.accuracy === 'coarse' || answer.ios?.accuracy === 'reduced');

/**
 * Whether a position may be read, asking the phone only where the answer can still change. Android opens a window of its
 * own for every request, also when location is allowed already: nothing is seen of it, but it takes the keyboard away from
 * whoever is typing. So the answer the phone holds is looked at first.
 * `quiet`: something that comes by itself never asks. A tap asks again where only the approximate location is allowed.
 */
export async function mayReadPosition<T extends LocationAnswer>(io: { now: () => Promise<T>; request: () => Promise<T> }, quiet: boolean): Promise<boolean> {
  const now = await io.now().catch(() => null);
  if (quiet) return Boolean(now?.granted);
  if (now?.granted && !onlyApproximate(now)) return true;
  return (await io.request()).granted;
}

/**
 * Why a route or live location can't start with this answer, in words for the traveller; null when it can.
 *
 * A live link may be approximate: its page draws how exact it is. A route may not. It leaves out every position that is
 * more than 75 m off (MAX_ACCURACY_M in geo.ts), so until 27 December 2026 it said "Recording" all day and drew nothing.
 */
export function whyNotLocation(answer: LocationAnswer, wanted: 'route' | 'live'): string | null {
  if (!answer.granted) {
    return answer.canAskAgain === false
      ? 'Wayfare isn’t allowed to use your location. Allow it in your phone’s settings, then try again.'
      : 'Location permission is required for route recording and live location.';
  }
  // Tapping Start again brings Android's question back once or twice; after that only the settings help.
  return wanted === 'route' && onlyApproximate(answer)
    ? 'Your approximate location is too rough to draw a route. Start again and choose the precise one, or turn on precise location for Wayfare in your phone’s settings.'
    : null;
}

type StopAllIO = {
  /** Ends the live link on the server (and forgets it here). Throws if that isn't confirmed. */
  endLive: () => Promise<void>;
  hasLive: () => Promise<boolean>;
  clearTrip: () => Promise<void>;
  /** Makes the OS service match what is still wanted (here: nothing, so it stops). */
  refresh: () => Promise<void>;
};

/**
 * Stops route recording and live location together with ONE change to the OS service.
 *
 * Stopping them one after the other restarted the service in between (live off -> "route only"
 * -> route off), and on Android a foreground service that is stopped right after being started can
 * be left running with its notification (seen after "Delete account"). So both wishes are cleared
 * first and the service is changed once. If the live link can't be ended, nothing is cleared, so
 * the caller's action (sign out, delete account) stays retryable.
 */
export async function stopAllLocation(io: StopAllIO) {
  if (await io.hasLive()) await io.endLive();
  await io.clearTrip();
  await io.refresh();
}

type SettleIO = {
  intent: () => Promise<LocationIntent>;
  running: () => Promise<boolean>;
  /** The running service was started for a live link (its notification says so). */
  startedForLive: () => boolean;
  /** Android only lets an app that is on screen change its location notification. */
  onScreen: () => boolean;
  stop: () => Promise<void>;
  /** Gives the running service its route-only settings, without stopping it first. */
  relabel: () => Promise<void>;
};

/**
 * A live link ends by itself when its time is up, and nobody taps "Stop sharing" then. Makes the
 * phone's location service follow: stopped when nothing wants it any more; kept when a route is
 * still recording, with a notification that no longer says it shares the live location.
 *
 * The recording service is never stopped and started again here: this runs in the background too,
 * where Android refuses the start, and the route would be lost.
 */
export async function settleLocation(io: SettleIO): Promise<'stopped' | 'relabelled' | 'kept'> {
  if (!(await io.running())) return 'kept';
  const intent = await io.intent();
  if (!wantsLocationUpdates(intent)) {
    await io.stop();
    return 'stopped';
  }
  if (!intent.live && io.startedForLive() && io.onScreen()) {
    await io.relabel();
    return 'relabelled';
  }
  return 'kept';
}

type ResumeIO = {
  intent: () => Promise<LocationIntent>;
  /** The phone still has Wayfare's location updates switched on. */
  running: () => Promise<boolean>;
  /** By now the phone gives only the approximate location: it was changed in the settings. */
  onlyApproximate: () => Promise<boolean>;
  /** Makes the OS service match what is wanted: starts it again, or stops it. */
  refresh: () => Promise<void>;
  clearTrip: () => Promise<void>;
};

/**
 * On app start: if route recording or a live link was on, start the phone's location service
 * again. After the app is closed completely (or the phone's battery saver kills it) Android stops
 * the service, but the journey kept saying "Recording". If the service can't start (for example
 * location permission was taken away), the route stops saying it records; the live link stays
 * listed so the traveller can end it from Safety. A route also stops when only the approximate
 * location is left, because none can be drawn from that; a live link goes on with it.
 * If nothing wants location but the phone still has it on (a live link ran out while the app was
 * closed), it is switched off. Returns what happened, for the caller to tell the traveller.
 */
export async function resumeLocationOnLaunch(io: ResumeIO): Promise<'idle' | 'resumed' | 'route-stopped' | 'live-paused'> {
  const intent = await io.intent();
  if (!wantsLocationUpdates(intent)) {
    if (await io.running()) await io.refresh();
    return 'idle';
  }
  const tooRough = !!intent.tripId && (await io.onlyApproximate());
  if (tooRough) await io.clearTrip();
  try {
    await io.refresh();
    return tooRough ? 'route-stopped' : 'resumed';
  } catch {
    if (!intent.tripId) return 'live-paused';
    if (!tooRough) await io.clearTrip();
    return 'route-stopped';
  }
}
