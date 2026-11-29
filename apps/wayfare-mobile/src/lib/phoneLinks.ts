import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';
import { calendarEventFor, type CalendarTrip } from './phoneLinkRules';

/**
 * Opens the phone's calendar app with the journey filled in (all-day, its dates and place). Wayfare
 * gets no calendar access; you save it there. Returns false where that isn't possible.
 */
export async function addTripToCalendar(trip: CalendarTrip): Promise<boolean> {
  const event = calendarEventFor(trip);
  if (!event || Platform.OS === 'web') return false;
  await Calendar.createEventInCalendarAsync(event);
  return true;
}
