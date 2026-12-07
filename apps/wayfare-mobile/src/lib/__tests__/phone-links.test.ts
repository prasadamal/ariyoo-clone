import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { calendarEventFor, calendarFormNeedsAccess } from '../phoneLinkRules';

test('a journey becomes an all-day calendar event ending the day after its last day', () => {
  const e = calendarEventFor({ title: 'Goa', starts_on: '2026-12-20', ends_on: '2026-12-24', destination: 'Goa' })!;
  assert.equal(e.allDay, true);
  assert.equal(e.startDate.getDate(), 20);
  assert.equal(e.endDate.getDate(), 25);
  assert.equal(e.location, 'Goa');
  assert.equal(calendarEventFor({ title: 'Someday', starts_on: null, ends_on: null }), null);
  const open = calendarEventFor({ title: 'Open', starts_on: '2026-12-20', ends_on: null })!;
  assert.equal(open.endDate.getDate(), 21);
});


test('only iOS before 17 needs calendar access to show the new-event form', () => {
  assert.equal(calendarFormNeedsAccess('ios', '16.7'), true);
  assert.equal(calendarFormNeedsAccess('ios', '17.0'), false);
  assert.equal(calendarFormNeedsAccess('ios', '26.1'), false);
  assert.equal(calendarFormNeedsAccess('ios', 'unknown'), true);
  assert.equal(calendarFormNeedsAccess('android', 34), false);
});

test('the calendar helper uses expo-calendar/legacy (the main entry point only throws in this SDK)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../phoneLinks.ts'), 'utf8');
  assert.match(src, /from 'expo-calendar\/legacy'/);
  assert.doesNotMatch(src, /from 'expo-calendar'/);
});
