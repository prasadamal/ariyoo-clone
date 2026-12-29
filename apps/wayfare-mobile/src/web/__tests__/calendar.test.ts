import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarEventFor } from '../../lib/phoneLinkRules';
import { calendarFile, googleCalendarUrl } from '../calendarRules';

const trip = calendarEventFor({ title: 'Spiti, with friends; at last', starts_on: '2027-06-12', ends_on: '2027-06-20', destination: 'Kaza' })!;

test('a journey is an all-day event, its last day included', () => {
  const url = new URL(googleCalendarUrl(trip));
  assert.equal(url.host, 'calendar.google.com');
  assert.equal(url.searchParams.get('dates'), '20270612/20270621');
  assert.equal(url.searchParams.get('text'), 'Spiti, with friends; at last');
  assert.equal(url.searchParams.get('location'), 'Kaza');
  const file = calendarFile([trip], new Date('2026-12-29T08:00:00Z'), () => 'a');
  assert.match(file, /DTSTART;VALUE=DATE:20270612\r\nDTEND;VALUE=DATE:20270621\r\n/);
  assert.match(file, /SUMMARY:Spiti\\, with friends\\; at last\r\n/);
  assert.match(file, /DTSTAMP:20261229T080000Z\r\n/);
});

test('a daily reminder rings at the same hour on every day of the journey', () => {
  const event = { title: 'Write today’s page', startDate: new Date(2027, 5, 12, 21), endDate: new Date(2027, 5, 12, 21, 10), daily: { times: 9 }, alarm: 0 };
  assert.equal(new URL(googleCalendarUrl(event)).searchParams.get('recur'), 'RRULE:FREQ=DAILY;COUNT=9');
  const file = calendarFile([event], new Date(), () => 'b');
  assert.match(file, /DTSTART:20270612T210000\r\n/);
  assert.match(file, /RRULE:FREQ=DAILY;COUNT=9\r\n/);
  assert.match(file, /BEGIN:VALARM\r\nACTION:DISPLAY\r\n[^\r]*\r\nTRIGGER:-PT0M\r\nEND:VALARM/);
});

test('long lines are folded and nothing in a title can add a line of its own', () => {
  const file = calendarFile([{ ...trip, title: `മൂന്നാർ ${'യാത്ര '.repeat(30)}\nBEGIN:VEVENT` }], new Date(), () => 'c');
  for (const line of file.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal(file.split('\r\n').filter(l => l === 'BEGIN:VEVENT').length, 1);
});
