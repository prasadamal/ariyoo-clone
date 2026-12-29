// The legacy entry point: in this Expo version the calendar
// functions from the package's main entry point are stubs that always throw (test: phone-links.test.ts).
import * as Calendar from 'expo-calendar/legacy';
import { Platform } from 'react-native';
import { calendarEventFor, calendarFormNeedsAccess, type CalendarTrip } from './phoneLinkRules';

/**
 * Opens the phone's calendar form with the journey filled in (all-day, its dates and place); you
 * save it there. Wayfare reads nothing from your calendar. iOS 16 asks for calendar access first,
 * as that version requires it. A browser asks which calendar (src/web/calendar.ts). Returns false where that isn't
 * possible or access was refused.
 */
export async function addTripToCalendar(trip: CalendarTrip): Promise<boolean> {
  const event = calendarEventFor(trip);
  if (!event) return false;
  if (calendarFormNeedsAccess(Platform.OS, Platform.Version)) {
    const perm = await Calendar.requestCalendarPermissionsAsync();
    if (!perm.granted) return false;
  }
  await Calendar.createEventInCalendarAsync(event);
  return true;
}
