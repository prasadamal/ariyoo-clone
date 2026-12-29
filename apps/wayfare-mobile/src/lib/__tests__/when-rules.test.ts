import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toDayString } from '../format';
import { routeRecordingState } from '../routeRules';
import { clockOf, DAY_PARTS, dayChoices, dayLabel, dayPartOf, defaultExpenseDay, lastDayOf, MAX_DAY_CHOICES, momentAt, parseClock, pickedRange, resolveMomentTime, whenProblem } from '../whenRules';

const NOW = new Date(2026, 11, 4, 9, 30); // Fri 4 Dec 2026, 9:30 am on the phone's clock

test('a finished journey offers its own days, newest first, and today on top', () => {
  const days = dayChoices('2026-08-12', '2026-08-14', NOW);
  assert.deepEqual(days.map(d => d.day), ['2026-12-04', '2026-08-14', '2026-08-13', '2026-08-12']);
  assert.equal(days[0].label, 'Today');
  assert.match(days[1].label, /^Day 3 · /);
  assert.match(days[3].label, /^Day 1 · /);
});

test('an open-ended journey runs to today, and today is its latest day', () => {
  const days = dayChoices('2026-12-02', null, NOW);
  assert.deepEqual(days.map(d => d.day), ['2026-12-04', '2026-12-03', '2026-12-02']);
  assert.equal(days[0].label, 'Day 3 · Today');
  assert.equal(days[1].label, 'Day 2 · Yesterday');
});

test('a journey without dates offers today; a coming one offers its days and today', () => {
  assert.deepEqual(dayChoices(null, null, NOW).map(d => d.label), ['Today']);
  const coming = dayChoices('2026-12-20', '2026-12-21', NOW).map(d => d.day);
  assert.deepEqual(coming, ['2026-12-21', '2026-12-20', '2026-12-04']);
});

test('a moment on a journey you are on: today first, then back to day 1, and no day still to come', () => {
  const days = dayChoices('2026-12-01', '2026-12-10', NOW, { soFar: true });
  assert.deepEqual(days.map(d => d.day), ['2026-12-04', '2026-12-03', '2026-12-02', '2026-12-01']);
  assert.equal(days[0].label, 'Day 4 · Today');
  assert.equal(days[1].label, 'Day 3 · Yesterday');
  // On its first day, and before it starts, there is only today; over or open-ended, nothing changes.
  assert.deepEqual(dayChoices('2026-12-04', '2026-12-10', NOW, { soFar: true }).map(d => d.label), ['Day 1 · Today']);
  assert.deepEqual(dayChoices('2026-12-20', '2026-12-21', NOW, { soFar: true }).map(d => d.label), ['Today']);
  assert.deepEqual(dayChoices('2026-08-12', '2026-08-14', NOW, { soFar: true }), dayChoices('2026-08-12', '2026-08-14', NOW));
  assert.deepEqual(dayChoices('2026-12-02', null, NOW, { soFar: true }), dayChoices('2026-12-02', null, NOW));
  // Money can be for a day still to come (a hotel paid ahead): every day of the journey stays there.
  assert.equal(dayChoices('2026-12-01', '2026-12-10', NOW).length, 10);
});

test('a day outside the journey is named too, without a day number', () => {
  assert.equal(dayLabel('2026-12-20', '2026-12-01', '2026-12-10', NOW), 'Sun, 20 Dec');
  assert.equal(dayLabel('2026-11-30', '2026-12-01', '2026-12-10', NOW), 'Mon, 30 Nov');
  assert.equal(dayLabel('2026-12-05', '2026-12-01', '2026-12-10', NOW), 'Day 5 · Sat, 5 Dec');
});

test('a very long journey offers at most its last 60 days (plus today)', () => {
  const days = dayChoices('2026-01-01', '2026-11-30', NOW);
  assert.equal(days.length, MAX_DAY_CHOICES + 1);
  assert.equal(days[1].day, '2026-11-30');
});

test('a day from another year says so', () => {
  const days = dayChoices('2025-12-30', '2025-12-31', NOW);
  assert.match(days[1].label, /2025/);
});

test('clock times: only real 24-hour times', () => {
  assert.deepEqual(parseClock('18:05'), { h: 18, m: 5 });
  assert.deepEqual(parseClock('7:30'), { h: 7, m: 30 });
  for (const bad of ['24:00', '18:60', '1805', '', 'ab:cd', '18:5']) assert.equal(parseClock(bad), null, bad);
});

test('a moment set to a day and time keeps that local day, whatever the time zone', () => {
  const iso = momentAt('2026-08-14', '00:15');
  assert.ok(iso);
  const d = new Date(iso!);
  assert.equal(toDayString(d), '2026-08-14');
  assert.equal(clockOf(iso!), '00:15');
  assert.equal(momentAt('2026-08-14', '25:00'), null);
  assert.equal(momentAt('not a day', '10:00'), null);
});

test('a moment’s time: the one you set, else the photo’s, else now', () => {
  assert.equal(resolveMomentTime('2026-08-14T10:00:00.000Z', '2026-08-13T10:00:00.000Z', NOW), '2026-08-14T10:00:00.000Z');
  assert.equal(resolveMomentTime(null, '2026-08-13T10:00:00.000Z', NOW), '2026-08-13T10:00:00.000Z');
  assert.equal(resolveMomentTime(null, null, NOW), NOW.toISOString());
});

test('a moment can’t be set in the future, or to a time that isn’t one', () => {
  assert.equal(whenProblem(momentAt('2026-12-04', '09:00'), NOW), null);
  assert.equal(whenProblem(new Date(NOW.getTime() + 30_000).toISOString(), NOW), null); // "now", a moment ago
  assert.match(whenProblem(momentAt('2026-12-04', '18:00'), NOW) ?? '', /hasn.t happened/);
  assert.match(whenProblem(null, NOW) ?? '', /24-hour/);
});

test('an expense added after the journey goes on its last day; otherwise today', () => {
  assert.equal(defaultExpenseDay('2026-08-12', '2026-08-14', NOW), '2026-08-14');
  assert.equal(defaultExpenseDay('2026-12-01', '2026-12-10', NOW), '2026-12-04');
  assert.equal(defaultExpenseDay('2026-12-20', '2026-12-21', NOW), '2026-12-04');
  assert.equal(defaultExpenseDay(null, null, NOW), '2026-12-04');
  assert.equal(defaultExpenseDay('2026-11-01', null, NOW), '2026-12-04');
});

test('route recording: complete keeps the route, dates over asks first, recording can always stop', () => {
  assert.equal(routeRecordingState('active', '2026-12-01', '2026-12-10', false, NOW), 'ready');
  assert.equal(routeRecordingState('active', null, null, false, NOW), 'ready');
  assert.equal(routeRecordingState('active', '2026-11-01', null, false, NOW), 'ready'); // open-ended: on the road
  assert.equal(routeRecordingState('active', '2026-08-12', '2026-08-14', false, NOW), 'over');
  assert.equal(routeRecordingState('completed', '2026-12-01', '2026-12-10', false, NOW), 'completed');
  assert.equal(routeRecordingState('completed', '2026-08-12', '2026-08-14', true, NOW), 'recording');
});

test('only a first day tapped on the calendar: no end date, not a journey of one day', () => {
  const day = (d: number, h = 0) => new Date(2026, 11, d, h);
  // Until 28 December 2026 this was saved as 24 to 24 December: every moment could only go on "Day 1".
  assert.deepEqual(pickedRange(day(24), undefined), { startsOn: '2026-12-24', endsOn: null });
  assert.deepEqual(pickedRange(day(24), day(24, 23)), { startsOn: '2026-12-24', endsOn: '2026-12-24' }, 'the same day twice is one day');
  assert.deepEqual(pickedRange(day(24), day(27, 23)), { startsOn: '2026-12-24', endsOn: '2026-12-27' });
  assert.deepEqual(pickedRange(undefined, undefined), { startsOn: null, endsOn: null });
  assert.equal(dayChoices(pickedRange(new Date(2026, 11, 1), undefined).startsOn, null, NOW, { soFar: true }).length, 4);
});

test('ending a journey without an end date: today, or the last moment of one from long ago', () => {
  assert.equal(lastDayOf('2026-11-28', new Date(2026, 11, 3, 12), NOW), '2026-12-04', 'back home, nothing written today');
  assert.equal(lastDayOf('2026-11-28', null, NOW), '2026-12-04');
  assert.equal(lastDayOf('2023-05-10', new Date(2023, 4, 14, 12), NOW), '2023-05-14', 'an old journey written up now');
  assert.equal(lastDayOf('2023-05-10', new Date(2023, 4, 1, 12), NOW), '2026-12-04', 'a moment from before it says nothing about its end');
  assert.equal(lastDayOf('2026-12-20', null, NOW), '2026-12-20', 'ended before it began');
});

test('the time of day comes with the time: morning, noon, evening or night', () => {
  const parts = { '05:00': 'Morning', '08:00': 'Morning', '11:59': 'Morning', '12:00': 'Noon', '13:00': 'Noon', '16:59': 'Noon', '17:00': 'Evening', '19:00': 'Evening', '20:59': 'Evening', '21:00': 'Night', '22:52': 'Night', '00:01': 'Night', '04:59': 'Night' };
  for (const [clock, part] of Object.entries(parts)) assert.equal(dayPartOf(clock), part, clock);
  for (const p of DAY_PARTS) assert.equal(dayPartOf(p.t), p.label, 'what a tap sets stays chosen');
  for (const half of ['', '2', '22:', '22:5', '24:00']) assert.equal(dayPartOf(half), null, half);
});
