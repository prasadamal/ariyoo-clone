import assert from 'node:assert/strict';
import test from 'node:test';
import { addCompanion, calendarEventFor } from '../phoneLinkRules';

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

test('picked companions are added once', () => {
  assert.equal(addCompanion('', 'Arif'), 'Arif');
  assert.equal(addCompanion('Arif, Neha', 'neha'), 'Arif, Neha');
  assert.equal(addCompanion('Arif', ' Neha '), 'Arif, Neha');
  assert.equal(addCompanion('x'.repeat(198), 'Neha'), 'x'.repeat(198));
});
