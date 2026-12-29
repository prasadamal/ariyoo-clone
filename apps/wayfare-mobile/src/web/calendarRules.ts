/** An event for the calendar on this phone, as a Google Calendar page or a file (tested in __tests__/calendar.test.ts). */
export type WebEvent = {
  title: string;
  startDate: Date;
  endDate: Date;
  allDay?: boolean;
  location?: string;
  notes?: string;
  url?: string;
  /** Every day at this time, for so many days. */
  daily?: { times: number };
  /** Rings this many minutes before (0: at the start). */
  alarm?: number;
};

const two = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
/** Without a zone: 9 pm stays 9 pm wherever the journey goes. */
const clock = (d: Date) => `${day(d)}T${two(d.getHours())}${two(d.getMinutes())}00`;
const when = (d: Date, e: WebEvent) => (e.allDay ? day(d) : clock(d));
const repeat = (e: WebEvent) => (e.daily ? `RRULE:FREQ=DAILY;COUNT=${e.daily.times}` : null);

export function googleCalendarUrl(e: WebEvent): string {
  const details = [e.notes, e.url].filter(Boolean).join('\n');
  const q: [string, string | null | undefined][] = [['action', 'TEMPLATE'], ['text', e.title], ['dates', `${when(e.startDate, e)}/${when(e.endDate, e)}`], ['location', e.location], ['details', details], ['recur', repeat(e)]];
  return `https://calendar.google.com/calendar/render?${q.filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join('&')}`;
}

const escaped = (text: string) => text.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** Calendar files allow 75 bytes in a line; longer ones go on after a space. */
function folded(line: string): string {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let now = '';
  for (const c of line) {
    if (bytes(now + c) > 73) {
      out.push(now);
      now = '';
    }
    now += c;
  }
  return [...out, now].join('\r\n ');
}

export function calendarFile(events: WebEvent[], stamp: Date, id: (i: number) => string): string {
  const now = `${stamp.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ariyoo//Wayfare//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  events.forEach((e, i) => {
    const kind = e.allDay ? ';VALUE=DATE' : '';
    lines.push('BEGIN:VEVENT', `UID:${id(i)}@wayfare.ariyoo.app`, `DTSTAMP:${now}`, `DTSTART${kind}:${when(e.startDate, e)}`, `DTEND${kind}:${when(e.endDate, e)}`, `SUMMARY:${escaped(e.title)}`);
    if (e.location) lines.push(`LOCATION:${escaped(e.location)}`);
    if (e.notes) lines.push(`DESCRIPTION:${escaped(e.notes)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    const again = repeat(e);
    if (again) lines.push(again);
    if (e.allDay) lines.push('TRANSP:TRANSPARENT');
    if (e.alarm != null) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escaped(e.title)}`, `TRIGGER:-PT${e.alarm}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return `${lines.map(folded).join('\r\n')}\r\n`;
}
