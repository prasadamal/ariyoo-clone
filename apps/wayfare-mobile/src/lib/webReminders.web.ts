/**
 * Reminders that ring with Wayfare closed. A website can't do that, but the calendar on every phone can: so these are
 * put in it, once, and rung by the phone itself.
 */
import { addToCalendar } from '../web/calendar';
import type { WebEvent } from '../web/calendarRules';
import { showDialog } from '../web/dialog';
import { hourLabel, REMINDER_HOURS } from './diaryReminder';
import type { LocalTrip } from './localDb';
import { nudgePlan } from './packingNudges';
import { tripStatus } from './tripList';

const page = (path: string) => `${window.location.origin}${process.env.EXPO_PUBLIC_WEB_BASE_URL ?? ''}${path}`;
const minutesLater = (from: Date, minutes: number) => new Date(from.getTime() + minutes * 60_000);

/** Every evening for a year. */
export async function addDiaryReminderToCalendar(): Promise<boolean> {
  const which = await showDialog('Remind me every day at', undefined, [...REMINDER_HOURS.map(h => ({ text: hourLabel(h) })), { text: 'Not now', style: 'cancel' as const }], true);
  if (which < 0 || which >= REMINDER_HOURS.length) return false;
  const at = new Date();
  at.setHours(REMINDER_HOURS[which], 0, 0, 0);
  if (at.getTime() < Date.now()) at.setDate(at.getDate() + 1);
  return addToCalendar([{ title: 'Your diary is waiting ✍️', notes: 'A line or two about today: it only takes a minute.', url: page('/journal/'), startDate: at, endDate: minutesLater(at, 10), daily: { times: 365 }, alarm: 0 }], 'wayfare-diary');
}

/** Three days before each journey ahead and the evening before, as in the phone app. */
export async function addPackingRemindersToCalendar(trips: LocalTrip[]): Promise<'added' | 'none' | 'cancelled'> {
  const events: WebEvent[] = trips
    .filter(t => t.starts_on && tripStatus(t) === 'upcoming')
    .flatMap(t => nudgePlan(t.starts_on!).map(p => ({ title: `Pack for ${t.title}`, notes: p.kind === 'three-days' ? 'It starts in 3 days.' : 'It starts tomorrow.', url: page(`/trip/${t.id}?tab=pack&open=packing`), startDate: p.at, endDate: minutesLater(p.at, 15), alarm: 0 })));
  if (!events.length) return 'none';
  return (await addToCalendar(events, 'wayfare-packing')) ? 'added' : 'cancelled';
}
