import * as Location from 'expo-location';
import { within } from './timeLimit';

/** Where the phone is now, or a plain message when it can't tell (indoors, in a basement). */
export async function freshPosition(accuracy: Location.Accuracy, waitMs = 20_000): Promise<Location.LocationObject> {
  const position = await within(Location.getCurrentPositionAsync({ accuracy }), waitMs);
  if (!position) throw new Error('Couldn’t find where you are. Try again near a window or outside.');
  return position;
}
