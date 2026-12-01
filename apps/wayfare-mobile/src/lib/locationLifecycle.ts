/**
 * Order of the phone's location service changes for route recording and live location (they share
 * one OS service). Pure so the order can be tested without a phone; locationTask.ts supplies the IO.
 */

export type LocationIntent = { tripId: string | null; live: boolean };

/** Route recording or a live link wants the phone's location updates running. */
export function wantsLocationUpdates(intent: LocationIntent) {
  return !!intent.tripId || intent.live;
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

type ResumeIO = {
  intent: () => Promise<LocationIntent>;
  /** Restarts the OS service for what is wanted. */
  refresh: () => Promise<void>;
  clearTrip: () => Promise<void>;
};

/**
 * On app start: if route recording or a live link was on, start the phone's location service
 * again. After the app is closed completely (or the phone's battery saver kills it) Android stops
 * the service, but the journey kept saying "Recording". If the service can't start (for example
 * location permission was taken away), the route stops saying it records; the live link stays
 * listed so the traveller can end it from Safety.
 * Returns what happened, for the caller to tell the traveller.
 */
export async function resumeLocationOnLaunch(io: ResumeIO): Promise<'idle' | 'resumed' | 'route-stopped'> {
  const intent = await io.intent();
  if (!wantsLocationUpdates(intent)) return 'idle';
  try {
    await io.refresh();
    return 'resumed';
  } catch {
    if (intent.tripId) await io.clearTrip();
    return 'route-stopped';
  }
}
