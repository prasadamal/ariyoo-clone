import * as Calendar from 'expo-calendar';
import * as Contacts from 'expo-contacts';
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

/** Lets you pick one contact; returns their name (null when cancelled or not allowed). */
export async function pickContactName(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  const perm = await Contacts.requestPermissionsAsync();
  if (!perm.granted) throw new Error('Allow contacts to pick a companion, or type their name.');
  const contact = await Contacts.presentContactPickerAsync();
  const name = contact?.firstName?.trim() || contact?.name?.trim() || null;
  return name;
}
