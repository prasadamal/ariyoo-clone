/** "Add to calendar" in a browser: in place of expo-calendar/legacy there (metro.config.js). */
import { uuid } from '../lib/id';
import { calendarFile, googleCalendarUrl, type WebEvent } from './calendarRules';
import { showDialog } from './dialog';
import { openShareSheet } from './shareSheet';
import { download } from './sharing';

/** Which calendar? An iPhone's own opens the file; Google's opens as a page. False when it was put away. */
export async function addToCalendar(events: WebEvent[], fileName: string): Promise<boolean> {
  const which = await showDialog('Which calendar?', undefined, [{ text: 'Not now', style: 'cancel' }, { text: 'Google Calendar' }, { text: 'Apple or another calendar' }], true);
  if (which === 1) {
    // One page for one event: for several, only the first would come along.
    const page = googleCalendarUrl(events[0]);
    if (!window.open(page, '_blank', 'noopener')) window.location.assign(page);
    return true;
  }
  if (which !== 2) return false;
  const file = new File([calendarFile(events, new Date(), () => uuid())], `${fileName}.ics`, { type: 'text/calendar' });
  // From the Home Screen an iPhone has no downloads: the share sheet offers the calendar there.
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try {
      await openShareSheet({ files: [file] });
      return true;
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return false;
    }
  }
  download(file);
  return true;
}

export async function createEventInCalendarAsync(event: WebEvent) {
  const done = await addToCalendar([event], 'wayfare-journey');
  return { action: done ? 'done' : 'canceled', id: null };
}
export const requestCalendarPermissionsAsync = async () => ({ granted: true });
