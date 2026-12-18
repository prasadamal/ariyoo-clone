import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { LiveActivityFactory } from 'expo-widgets';
import { trackDistanceKm } from './geo';
import {
  activityStep,
  formatActivityKm,
  kmDue,
  type ActivityIntent,
  type JourneyActivityProps,
  type StoredActivity,
} from './journeyActivityRules';
import { listTrackPoints } from './localDb';
import { reportError } from './telemetry';

/**
 * iPhone: keeps the Lock Screen / Dynamic Island Live Activity in step with route recording and
 * live location. Android shows its foreground-service notification instead, so everything here is
 * a no-op there. A Live Activity is a courtesy: nothing here may ever stop or fail recording, so
 * every error is swallowed (and reported without details).
 */

const KEY = 'wayfare_journey_activity_v1';

let factory: LiveActivityFactory<JourneyActivityProps> | null | undefined;
function journeyActivity(): LiveActivityFactory<JourneyActivityProps> | null {
  if (Platform.OS !== 'ios') return null;
  if (factory === undefined) {
    try {
      // Loaded only on iPhone: it registers the layout with iOS's widget process.
      factory = (require('../ios/JourneyActivity') as { default: LiveActivityFactory<JourneyActivityProps> }).default;
    } catch {
      factory = null;
    }
  }
  return factory;
}

async function readStored(): Promise<StoredActivity | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredActivity) : null;
  } catch {
    return null;
  }
}

async function writeStored(value: StoredActivity | null) {
  if (value) await AsyncStorage.setItem(KEY, JSON.stringify(value));
  else await AsyncStorage.removeItem(KEY);
}

/**
 * Makes the Live Activity match what the location service is doing. Called by locationTask.ts
 * under its location lock, after every start/stop/refresh of the service.
 */
export async function syncJourneyActivity(intent: ActivityIntent): Promise<void> {
  const f = journeyActivity();
  if (!f) return;
  try {
    const instances = f.getInstances();
    const stored = await readStored();
    const now = Date.now();
    const step = activityStep(stored, instances.length > 0, intent, now);
    if (step.kind === 'none') return;
    if (step.kind === 'end') {
      await Promise.all(instances.map(i => i.end('immediate').catch(() => undefined)));
      await writeStored(null);
      return;
    }
    // A live link's activity is out of date once the link ends; iOS dims it then.
    const stale = step.props.liveUntil && !step.props.route ? new Date(step.props.liveUntil) : undefined;
    if (step.kind === 'start') {
      // Anything left over (an earlier run of the app) goes first, so there is only ever one.
      await Promise.all(instances.map(i => i.end('immediate').catch(() => undefined)));
      f.start(step.props, step.url, stale);
    } else {
      await instances[0].update(step.props, stale);
      await Promise.all(instances.slice(1).map(i => i.end('immediate').catch(() => undefined)));
    }
    await writeStored({ tripId: intent.tripId, props: step.props, kmAt: step.kind === 'start' ? 0 : stored?.kmAt ?? 0 });
  } catch (e) {
    // Live Activities switched off for Wayfare in Settings, or iOS refused: recording carries on.
    void reportError(e instanceof Error ? new Error(e.message.slice(0, 120)) : new Error('journey-activity'), 'journey-activity');
  }
}

/**
 * From the background location task: refresh the distance on the Lock Screen (at most every two
 * minutes) and follow a live link that ended on its own.
 */
export async function refreshJourneyActivity(intent: ActivityIntent): Promise<void> {
  const f = journeyActivity();
  if (!f) return;
  try {
    const stored = await readStored();
    const now = Date.now();
    const step = activityStep(stored, f.getInstances().length > 0, intent, now);
    if (step.kind !== 'none') return syncJourneyActivity(intent);
    if (!stored || !kmDue(stored, intent.tripId, now)) return;
    const km = formatActivityKm(trackDistanceKm(await listTrackPoints(intent.tripId!)));
    const instance = f.getInstances()[0];
    if (!instance) return;
    const props = { ...stored.props, km };
    if (km !== stored.props.km) await instance.update(props);
    await writeStored({ ...stored, props, kmAt: now });
  } catch (e) {
    void reportError(e instanceof Error ? new Error(e.message.slice(0, 120)) : new Error('journey-activity'), 'journey-activity');
  }
}
