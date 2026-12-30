import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { placeFromCoords, type FoundPlace } from './reverseGeocode';
import { trustedFix } from './fixTrust';
import { mayReadPosition } from './locationLifecycle';
import { heightAboveSea } from './seaLevel';

/** Where you are now: the place's name, and the point when the reading can be trusted. */
export type HerePlace = FoundPlace & {
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  /** A fresh, accurate reading from the phone's own location (not a fake-GPS app): the moment is verified. */
  verified: boolean;
  /** When the reading was taken (ms). */
  fixedAt: number;
};

/**
 * Tap the pin in the moment box: a fresh reading, named with the phone's own map lookup (free, no
 * key). A reading that is old, rough or from a fake-location app still names the place, but keeps
 * no point and isn't verified, so verified places can't be faked.
 *
 * `quiet`: a place that comes by itself. It opens no window of the phone's, neither the question for location nor the one
 * for better accuracy: either would close the keyboard in the middle of a sentence.
 */
export async function placeHere({ quiet = false }: { quiet?: boolean } = {}): Promise<HerePlace> {
  const allowed = await mayReadPosition(
    { now: () => Location.getForegroundPermissionsAsync(), request: () => Location.requestForegroundPermissionsAsync() },
    quiet
  );
  if (!allowed) throw new Error('Allow location to add where you are, or long-press the pin to type the place.');
  if (!(await Location.hasServicesEnabledAsync().catch(() => true))) throw new Error('Turn on location, or long-press the pin to type the place.');
  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: !quiet }),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 15_000)),
  ]);
  if (!fix) throw new Error('Couldn’t find where you are. Try again outside, or long-press the pin to type the place.');
  const place = await placeFromCoords(fix.coords.latitude, fix.coords.longitude);
  if (!place?.name && !place?.countryCode) throw new Error('Couldn’t name this place (no signal?). Long-press the pin to type it.');
  const verified = trustedFix({ mocked: fix.mocked, accuracy: fix.coords.accuracy, timestamp: fix.timestamp });
  return {
    ...place,
    latitude: verified ? fix.coords.latitude : null,
    longitude: verified ? fix.coords.longitude : null,
    altitude: verified ? heightAboveSea(fix.coords, Platform.OS) : null,
    verified,
    fixedAt: fix.timestamp,
  };
}
