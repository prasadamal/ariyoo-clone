import { createJournalGate, withJournalLock } from './journalGate';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { uuid } from './id';
import { createLiveShare, endLiveShare, keepEndingStoppedLink, pushLiveLocation, stopLiveShareHere } from './liveShare';
import { refreshJourneyActivity, syncJourneyActivity } from './journeyActivity';
import { getTrip, insertTrackPoint } from './localDb';
import {
  getActiveTripId,
  getLiveShareState,
  getTrackingMode,
  setActiveTripId,
  setTrackingMode,
  type TrackingMode,
} from './locationState';
import { resumeLocationOnLaunch, settleLocation, stopAllLocation } from './locationLifecycle';
import { freshPosition } from './position';
import { createPositionHold } from './positionHold';

const withLocationLock = createJournalGate();

export const WAYFARE_LOCATION_TASK = 'wayfare-trip-tracking';

/** While only a live link is on, a position closer than this to the last one sent isn't sent. */
const LIVE_MIN_MOVE_M = 25;

/** Since Android 16 the time a position is held counts, also while the location service runs (positionHold.ts). */
const heldTimeCounts = Platform.OS === 'android' && Number(Platform.Version) >= 36;
const hold = createPositionHold();

// Must be defined at module load so background relaunches find it (imported by the root layout).
TaskManager.defineTask(WAYFARE_LOCATION_TASK, async ({ data, error }) => {
  if (error) return;
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
  if (!locations.length) return;
  const taken = takePositions(locations);
  await (heldTimeCounts ? hold(taken) : taken);
});

/** Writes the positions into the route being recorded, and gives the last one to a live link. */
async function takePositions(locations: Location.LocationObject[]) {
  await withJournalLock(async () => {
    const tripId = await getActiveTripId();
    if (tripId && await getTrip(tripId)) {
      for (const loc of locations) {
        // A reading from a fake-location app never becomes part of a route (routes are the
        // GPS proof of where you went, the same rule as a pinned moment).
        if (loc.mocked) continue;
        await insertTrackPoint({
          id: uuid(),
          trip_id: tripId,
          recorded_at: new Date(loc.timestamp).toISOString(),
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          altitude_m: loc.coords.altitude,
          accuracy_m: loc.coords.accuracy,
        });
      }
    }
  });
  // The live link may have run out since the last reading: then the phone stops here, by itself.
  if ((await settleLocationUpdates().catch(() => 'kept')) === 'stopped') return;
  const recording = !!(await getActiveTripId());
  const last = locations[locations.length - 1];
  await pushLiveLocation({
    latitude: last.coords.latitude,
    longitude: last.coords.longitude,
    accuracy: last.coords.accuracy,
  }, recording ? 0 : LIVE_MIN_MOVE_M).catch(() => undefined);
  // iPhone: distance on the Lock Screen / Dynamic Island (no-op elsewhere; never throws).
  if (Platform.OS === 'ios') await withLocationLock(async () => refreshJourneyActivity(await activityIntent()));
}

/** What the Live Activity should show: the journey being recorded and when a live link ends. */
async function activityIntent() {
  const [tripId, live] = await Promise.all([getActiveTripId(), getLiveShareState()]);
  return { tripId, liveUntil: live ? new Date(live.expiresAt).getTime() : null };
}

async function requestPermissions() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) throw new Error('Location permission is required for route recording and live location.');
  // "While using" is enough: updates continue in the background through the Android foreground
  // service and the iOS location background mode, so Wayfare never asks for "Allow all the time".
}

/** Whether the running service was started with a live link on, and the alarm for when that link runs out. */
let startedForLive = false;
let liveEndTimer: ReturnType<typeof setTimeout> | null = null;

const updatesRunning = () => Location.hasStartedLocationUpdatesAsync(WAYFARE_LOCATION_TASK).catch(() => false);

/** Starts or stops OS location updates to match what is active (route recording / live share). */
async function refreshLocationUpdatesLocked() {
  if (await updatesRunning()) await Location.stopLocationUpdatesAsync(WAYFARE_LOCATION_TASK);
  await startWantedUpdates();
}

/** Starts the updates that are wanted now, or gives running ones their new settings. */
async function startWantedUpdates() {
  const [tripId, live, mode] = await Promise.all([getActiveTripId(), getLiveShareState(), getTrackingMode()]);
  if (liveEndTimer) clearTimeout(liveEndTimer);
  liveEndTimer = null;
  if (!tripId && !live) {
    await syncJourneyActivity({ tripId: null, liveUntil: null });
    return;
  }
  const precise = tripId && mode === 'precise';
  await Location.startLocationUpdatesAsync(WAYFARE_LOCATION_TASK, {
    accuracy: precise ? Location.Accuracy.High : Location.Accuracy.Balanced,
    timeInterval: precise ? 15_000 : 60_000,
    // Android, live link only: report every minute even when the phone lies still, so a link that
    // runs out is noticed. (iPhone has no time interval: 0 would report every second. There the
    // alarm below does it.)
    distanceInterval: precise ? 10 : !tripId && Platform.OS === 'android' ? 0 : 25,
    showsBackgroundLocationIndicator: true,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Fitness,
    foregroundService: {
      notificationTitle: 'Wayfare',
      notificationBody: tripId
        ? live
          ? 'Recording your route · sharing live location'
          : 'Recording your trip route'
        : 'Sharing your live location',
      notificationColor: '#6a01a3',
    },
  });
  startedForLive = !!live;
  if (live) {
    // Android holds this back while the app is off screen; there the next reading does the same.
    liveEndTimer = setTimeout(
      () => { void settleLocationUpdates().catch(() => undefined); },
      Math.max(0, new Date(live.expiresAt).getTime() - Date.now()) + 1000
    );
  }
  // iPhone: the Live Activity follows the service that is now running (no-op elsewhere; never throws).
  await syncJourneyActivity({ tripId, liveUntil: live ? new Date(live.expiresAt).getTime() : null });
}

async function startTripTrackingLocked(tripId: string, mode?: TrackingMode) {
  await requestPermissions();
  const previousTrip = await getActiveTripId();
  const previousMode = await getTrackingMode();
  if (mode) await setTrackingMode(mode);
  await setActiveTripId(tripId);
  try { await refreshLocationUpdatesLocked(); }
  catch (error) {
    await setActiveTripId(previousTrip);
    await setTrackingMode(previousMode);
    await refreshLocationUpdatesLocked().catch(() => undefined);
    throw error;
  }
}

async function stopTripTrackingLocked() {
  await setActiveTripId(null);
  await refreshLocationUpdatesLocked();
}

/** Returns the trip being recorded, clearing stale state if the OS stopped updates (e.g. reboot). */
async function getActiveTrackingTripIdLocked() {
  const tripId = await getActiveTripId();
  if (!tripId) return null;
  const running = await Location.hasStartedLocationUpdatesAsync(WAYFARE_LOCATION_TASK).catch(() => false);
  if (!running) {
    await setActiveTripId(null);
    return null;
  }
  return tripId;
}

async function startLiveSharingLocked(hours: number, label: string | null) {
  await requestPermissions();
  const pos = await freshPosition(Location.Accuracy.High);
  const state = await createLiveShare({
    hours,
    label,
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
  });
  try {
    await refreshLocationUpdatesLocked();
  } catch (error) {
    // The phone wouldn't start location updates (for example Android refused the location
    // notification). Don't leave a link that shows one old position as if it were live: end it.
    const ended = await endLiveShare().then(() => true, () => false);
    await refreshLocationUpdatesLocked().catch(() => undefined);
    const why = error instanceof Error && error.message ? ` (${error.message})` : '';
    throw new Error(
      ended
        ? `Couldn\u2019t start live location on this phone${why}. The link was turned off; try again.`
        : `Couldn\u2019t start live location on this phone${why}. Tap Stop sharing to turn the link off.`
    );
  }
  return state;
}

/** Stops at once on this phone; 'pending' = the link shows "ended" once the server is reached. */
async function stopLiveSharingLocked() {
  return stopLiveShareHere(refreshLocationUpdatesLocked);
}

/** Stops the phone's location service once a live link has run out and no route is recording. */
const settleLocationUpdates = () => withLocationLock(() => settleLocation({
  intent: async () => ({ tripId: await getActiveTripId(), live: !!(await getLiveShareState()) }),
  running: updatesRunning,
  startedForLive: () => startedForLive,
  onScreen: () => AppState.currentState === 'active',
  stop: refreshLocationUpdatesLocked,
  relabel: startWantedUpdates,
}));

// Back on screen: put right what Android didn't allow while the app was off screen.
AppState.addEventListener('change', state => {
  if (state === 'active') void settleLocationUpdates().catch(() => undefined);
});

export { getLiveShareState, getTrackingMode, setTrackingMode };
export type { TrackingMode };

// Route and live sharing share one OS task; keep its start/stop transitions ordered.
export const refreshLocationUpdates = () => withLocationLock(refreshLocationUpdatesLocked);
export const startTripTracking = (tripId: string, mode?: TrackingMode) => withLocationLock(() => startTripTrackingLocked(tripId, mode));
export const stopTripTracking = () => withLocationLock(stopTripTrackingLocked);
export const getActiveTrackingTripId = () => withLocationLock(getActiveTrackingTripIdLocked);
export const startLiveSharing = (hours: number, label: string | null) => withLocationLock(() => startLiveSharingLocked(hours, label));
export const stopLiveSharing = () => withLocationLock(stopLiveSharingLocked);

/** Stop local collection while retaining an older account's link for authenticated revocation. */
export const stopLocalLocationUpdates = () => withLocationLock(async () => {
  await setActiveTripId(null);
  if (await Location.hasStartedLocationUpdatesAsync(WAYFARE_LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(WAYFARE_LOCATION_TASK);
  }
  await syncJourneyActivity({ tripId: null, liveUntil: null });
});

/** Stops route recording and live location with one change to the phone's service (sign-out,
 * account deletion, wiping the phone). Throws, with nothing stopped, if the live link can't be ended. */
export const stopAllLocationUpdates = () => withLocationLock(() => stopAllLocation({
  hasLive: async () => !!(await getLiveShareState()),
  endLive: endLiveShare,
  clearTrip: () => setActiveTripId(null),
  refresh: refreshLocationUpdatesLocked,
}));

/** On app start: restart the phone's location service if route recording or a live link was on. */
export const resumeLocationUpdates = () => {
  // A link stopped here whose end the server hadn't confirmed: keep trying.
  keepEndingStoppedLink();
  return withLocationLock(() => resumeLocationOnLaunch({
  intent: async () => ({ tripId: await getActiveTripId(), live: !!(await getLiveShareState()) }),
  running: updatesRunning,
  refresh: refreshLocationUpdatesLocked,
  clearTrip: () => setActiveTripId(null),
}));
};
