import type { LocalTrip } from './localDb';

/** In a browser, daily and packing reminders go to the phone's own calendar (webReminders.web.ts). The app rings itself. */
export const addDiaryReminderToCalendar = async (): Promise<boolean> => false;
export const addPackingRemindersToCalendar = async (_trips: LocalTrip[]): Promise<'added' | 'none' | 'cancelled'> => 'none';
