import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AFTER_TRIP, datePills, dayBucket, dayStripCells, pillsInOrder, PRE_TRIP, swipeDay, tripDayLabel } from '../../features/trip/dayStripCells';

test('one cell per trip day, with the days that have moments marked', () => {
  const cells = dayStripCells('2026-11-28', '2026-11-30', ['2026-11-29']);
  assert.deepEqual(cells.map(c => [c.kind, c.n, c.day, c.hasMoments]), [
    ['day', 1, '2026-11-28', false],
    ['day', 2, '2026-11-29', true],
    ['day', 3, '2026-11-30', false],
  ]);
});

test('a one-day journey has no scroller', () => {
  assert.deepEqual(dayStripCells('2026-11-30', '2026-11-30', ['2026-11-30']), []);
  assert.deepEqual(dayStripCells('2026-11-30', null, ['2026-11-30']), []);
  assert.deepEqual(dayStripCells(null, null, []), []);
});

test('moments before or after the dates get one Before / After cell', () => {
  const cells = dayStripCells('2026-11-30', '2026-12-01', ['2026-11-20', '2026-11-22', '2026-12-05']);
  assert.deepEqual(cells.map(c => c.kind), ['before', 'day', 'day', 'after']);
  assert.equal(cells[0].day, '2026-11-22', 'Before jumps to the latest day before the trip');
  assert.equal(cells[3].day, '2026-12-05');
});

test('no dates: the trip runs from the first to the last moment; month ends roll over', () => {
  const cells = dayStripCells(null, null, ['2026-11-30', '2026-12-02']);
  assert.deepEqual(cells.map(c => c.day), ['2026-11-30', '2026-12-01', '2026-12-02']);
  assert.equal(dayStripCells('2026-01-01', '2027-12-31', []).length, 120, 'capped');
});

test('date pills: trip days plus other days with moments, in order', () => {
  const pills = datePills('2026-11-30', '2026-12-01', ['2026-11-20', '2026-11-30']);
  assert.deepEqual(pills.map(p => p.day), [PRE_TRIP, '2026-11-30', '2026-12-01']);
  assert.equal(pills[1].label, 'Day 1', 'just the day, no date');
  assert.equal(pills[2].label, 'Day 2');
  assert.equal(pills[0].label, 'Pre-trip');
  assert.deepEqual(datePills('2026-11-30', '2026-11-30', ['2026-11-30']), [], 'one day: nothing to switch');
  assert.deepEqual(
    datePills('2026-11-30', null, ['2026-11-20', '2026-11-22', '2026-11-23']).map(p => p.label),
    ['Pre-trip', 'Day 1'],
    'however many days before the trip: one Pre-trip'
  );
  assert.deepEqual(
    datePills('2026-11-30', '2026-11-30', ['2026-11-29', '2026-12-02', '2026-12-05']).map(p => p.day),
    [PRE_TRIP, '2026-11-30', AFTER_TRIP]
  );
});

test('a journey without an end date has every day up to today, also those without a moment', () => {
  const days = (start: string | null, moments: string[], today: string | null, end: string | null = null) => datePills(start, end, moments, today).map(p => p.label);
  // Until 28 December 2026 only days with a moment showed: one moment on day 1, and there was nothing else to choose.
  assert.deepEqual(days('2026-12-24', ['2026-12-24'], '2026-12-28'), ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5']);
  assert.deepEqual(days('2026-12-24', [], '2026-12-25'), ['Day 1', 'Day 2']);
  assert.deepEqual(days('2026-12-24', ['2026-12-20'], '2026-12-25'), ['Pre-trip', 'Day 1', 'Day 2']);
  // Not begun yet, begun today, or finished (no today given): as before.
  assert.deepEqual(days('2026-12-24', [], '2026-12-20'), []);
  assert.deepEqual(days('2026-12-24', ['2026-12-24'], '2026-12-24'), []);
  assert.deepEqual(days('2026-12-24', ['2026-12-24', '2026-12-27'], null), ['Day 1', 'Day 4']);
  // An end date still decides, and a journey without any dates goes by its moments.
  assert.deepEqual(days('2026-12-24', [], '2026-12-28', '2026-12-25'), ['Day 1', 'Day 2']);
  assert.deepEqual(days(null, ['2026-12-20', '2026-12-22'], '2026-12-28'), ['Day 1', 'Day 3']);
  // Years ago: its first days, the days with moments, and today; never hundreds more.
  const old = datePills('2023-05-10', null, ['2023-05-12', '2024-01-01'], '2026-12-28');
  assert.equal(old.length, 122);
  assert.deepEqual([old[0].label, old[119].label, old[120].day, old[121].day], ['Day 1', 'Day 120', '2024-01-01', '2026-12-28']);
});

test('day names: Day n during the trip, Pre-trip / After trip outside it', () => {
  const all = ['2026-11-27', '2026-11-28', '2026-11-30', '2026-12-01', '2026-12-03'];
  assert.equal(tripDayLabel('2026-11-30', '2026-11-30', '2026-12-01', all), 'Day 1');
  assert.equal(tripDayLabel('2026-12-01', '2026-11-30', '2026-12-01', all), 'Day 2');
  assert.equal(tripDayLabel('2026-11-27', '2026-11-30', '2026-12-01', all), 'Pre-trip', 'several days before: still one Pre-trip');
  assert.equal(tripDayLabel('2026-11-28', '2026-11-30', '2026-12-01', all), 'Pre-trip');
  assert.equal(tripDayLabel('2026-12-03', '2026-11-30', '2026-12-01', all), 'After trip');
  assert.equal(tripDayLabel('2026-12-09', '2026-11-30', null, all), 'Day 10', 'no end date: every day from the start counts');
  const undated = datePills(null, null, ['2026-11-21', '2026-11-20']);
  assert.deepEqual(undated.map(p => p.label), ['Day 1', 'Day 2'], 'no dates: the first moment is Day 1');
});

test('days fall into Pre-trip, a trip day, or After trip', () => {
  assert.equal(dayBucket('2026-11-01', '2026-11-30', '2026-12-01'), PRE_TRIP);
  assert.equal(dayBucket('2026-11-30', '2026-11-30', '2026-12-01'), '2026-11-30');
  assert.equal(dayBucket('2026-12-09', '2026-11-30', '2026-12-01'), AFTER_TRIP);
  assert.equal(dayBucket('2026-12-09', '2026-11-30', null), '2026-12-09', 'no end date: still the trip');
  assert.equal(dayBucket('2026-12-09', null, null), '2026-12-09');
});

test('a sideways swipe moves one pill along: All days, Pre-trip, Day 1, Day 2', () => {
  const order = [null, PRE_TRIP, '2026-11-30', '2026-12-01'];
  assert.equal(swipeDay(order, null, 1), PRE_TRIP);
  assert.equal(swipeDay(order, PRE_TRIP, 1), '2026-11-30');
  assert.equal(swipeDay(order, '2026-11-30', -1), PRE_TRIP);
  assert.equal(swipeDay(order, PRE_TRIP, -1), null, 'back to All days');
  assert.equal(swipeDay(order, null, -1), undefined, 'nothing before All days');
  assert.equal(swipeDay(order, '2026-12-01', 1), undefined, 'nothing after the last day');
});

test('the days stand in the order of the moments under them, and a day still to come is not offered', () => {
  const written = ['2026-12-20', '2026-12-24', '2026-12-31'];
  const pills = datePills('2026-12-24', '2027-01-01', written, '2026-12-31');
  const days = (newestFirst: boolean, today: string | null, moments: readonly string[] = written) => pillsInOrder(pills, newestFirst, today, moments).map(p => p.label);
  assert.deepEqual(days(true, '2026-12-31').slice(0, 3), ['Day 8', 'Day 7', 'Day 6'], 'newest first: today comes first');
  assert.equal(days(true, '2026-12-31').at(-1), 'Pre-trip', 'and what was before the trip comes last');
  assert.deepEqual(days(false, '2026-12-31').slice(0, 2), ['Pre-trip', 'Day 1']);
  assert.ok(!days(false, '2026-12-31').includes('Day 9'), 'tomorrow has nothing in it');
  assert.ok(days(true, '2026-12-31', [...written, '2027-01-01']).includes('Day 9'), 'unless a moment was written for it');
  assert.equal(days(false, null).at(-1), 'Day 9', 'a finished journey shows every day it had');
  assert.equal(pills[0].label, 'Pre-trip', 'the given list keeps its own order');
  assert.deepEqual(pillsInOrder(datePills('2026-12-31', '2027-01-04', ['2026-12-31'], '2026-12-31'), true, '2026-12-31', ['2026-12-31']), [], 'one day alone needs no row');
});
