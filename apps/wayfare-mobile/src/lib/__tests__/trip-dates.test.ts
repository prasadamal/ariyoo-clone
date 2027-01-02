import assert from 'node:assert/strict';
import { test } from 'node:test';
import { datesAfterAdding, datesAfterChange, datesInWords, datesKey, datesOf, datesOnOpening, mayStillBeOn, type Dates, type DatesNote } from '../tripDatesRules';
import { add, freshStart, phone, tripDates } from './standInCloud';

const TODAY = '2027-01-10';
const d = (starts_on: string | null, ends_on: string | null = null): Dates => ({ starts_on, ends_on });
const NONE = d(null);
const adding = (now: Dates, added: string[], before: string[] = [], note: DatesNote = {}, finished = false) => datesAfterAdding({ now, note, before, added, today: TODAY, finished });
const followed = (now: Dates): DatesNote => ({ by: 'things', dates: datesKey(now) });

test('nothing in it: no dates, a plan', () => {
  assert.equal(datesOf([], TODAY), null);
  assert.deepEqual(adding(NONE, []), { do: 'none' });
});

test('the first photos set the dates, from the first day to the last', () => {
  assert.deepEqual(adding(NONE, ['2026-12-29', '2026-12-27', '2026-12-28', '2026-12-28']), { do: 'set', dates: d('2026-12-27', '2026-12-29') });
  assert.equal(datesInWords(d('2026-12-27', '2026-12-29')), '27–29 Dec 2026');
});

test('something from today or yesterday: the journey still goes on, without an end', () => {
  assert.deepEqual(adding(NONE, ['2027-01-08', TODAY]), { do: 'set', dates: d('2027-01-08') });
  assert.deepEqual(adding(NONE, ['2027-01-09']), { do: 'set', dates: d('2027-01-09') });
  assert.deepEqual(adding(NONE, ['2027-01-08']), { do: 'set', dates: d('2027-01-08', '2027-01-08') });
  assert.match(datesInWords(d('2027-01-08')), /^from .*2027$/);
  // Marked complete: it has an end, whatever day it is.
  assert.deepEqual(adding(NONE, [TODAY], [], {}, true), { do: 'set', dates: d(TODAY, TODAY) });
});

test('more photos move the dates along, both ways; photos of the same days change nothing', () => {
  const now = d('2026-12-27', '2026-12-29');
  const before = ['2026-12-27', '2026-12-29'];
  assert.deepEqual(adding(now, ['2026-12-25'], before, followed(now)), { do: 'set', dates: d('2026-12-25', '2026-12-29') });
  assert.deepEqual(adding(now, ['2027-01-02'], before, followed(now)), { do: 'set', dates: d('2026-12-27', '2027-01-02') });
  assert.deepEqual(adding(now, ['2026-12-28'], before, followed(now)), { do: 'none' });
  // Back on the road after a break: it goes on again.
  assert.deepEqual(adding(now, [TODAY], before, followed(now)), { do: 'set', dates: d('2026-12-27') });
});

test('dates set on another phone follow too: they fit what is in the journey to the day', () => {
  const now = d('2026-12-27', '2026-12-29');
  assert.deepEqual(adding(now, ['2026-12-31'], ['2026-12-27', '2026-12-29']), { do: 'set', dates: d('2026-12-27', '2026-12-31') });
  // Chosen by hand on this one: they stay, and moving them is offered.
  assert.deepEqual(adding(now, ['2026-12-31'], ['2026-12-27', '2026-12-29'], { by: 'hand' }), { do: 'offer', dates: d('2026-12-27', '2026-12-31') });
});

test('a day far from the others is asked about, never just taken', () => {
  const now = d('2026-12-27', '2026-12-29');
  assert.equal(adding(now, ['2019-05-01'], ['2026-12-27', '2026-12-29'], followed(now)).do, 'offer');
  assert.equal(adding(NONE, ['2019-05-01', '2026-12-27']).do, 'offer');
  // One old journey on its own is fine.
  assert.deepEqual(adding(NONE, ['2019-05-01', '2019-05-04']), { do: 'set', dates: d('2019-05-01', '2019-05-04') });
  // A camera clock that runs ahead gives no dates.
  assert.deepEqual(adding(NONE, ['2031-01-01']), { do: 'none' });
});

test('dates chosen by hand stay when the photos are from those days', () => {
  const hand: DatesNote = { by: 'hand' };
  assert.deepEqual(adding(d('2027-01-02', '2027-01-06'), ['2027-01-03'], [], hand), { do: 'none' });
  assert.deepEqual(adding(d('2027-01-02'), [TODAY], [], hand), { do: 'none' });
});

test('chosen days that were only the plan: the first photos, all from other days, move them', () => {
  const hand: DatesNote = { by: 'hand' };
  assert.deepEqual(adding(d('2027-01-02', '2027-01-06'), ['2026-12-27', '2026-12-28'], [], hand), { do: 'set', dates: d('2026-12-27', '2026-12-28') });
  // Some from those days, some not: asked, and only once.
  const offer = adding(d('2027-01-02', '2027-01-06'), ['2026-12-30', '2027-01-03'], [], hand);
  assert.deepEqual(offer, { do: 'offer', dates: d('2026-12-30', '2027-01-06') });
  assert.deepEqual(adding(d('2027-01-02', '2027-01-06'), ['2026-12-30', '2027-01-03'], [], { ...hand, offered: '2026-12-30|2027-01-06' }), { do: 'none' });
  // An open end stays open.
  assert.deepEqual(adding(d('2027-01-02'), ['2026-12-30', '2027-01-03'], [], hand), { do: 'offer', dates: d('2026-12-30') });
});

test('a journey still to come keeps its dates: what is added now is about getting ready', () => {
  const plan = d('2027-02-01', '2027-02-05');
  assert.deepEqual(adding(plan, [TODAY], [], { by: 'hand' }), { do: 'none' });
  assert.deepEqual(adding(plan, ['2027-01-04'], []), { do: 'none' });
  assert.equal(adding(plan, ['2026-11-20'], [], { by: 'hand' }).do, 'offer', 'old pictures: asked, never moved');
});

test('dates that were taken back are left alone', () => {
  assert.deepEqual(adding(NONE, ['2026-12-27'], [], { by: 'no' }), { do: 'none' });
});

test('a moment deleted or put on another day: the dates fit again, and with none left it is a plan again', () => {
  const now = d('2026-12-27', '2026-12-29');
  assert.deepEqual(datesAfterChange(now, followed(now), ['2026-12-27', '2026-12-28'], TODAY), d('2026-12-27', '2026-12-28'));
  assert.deepEqual(datesAfterChange(now, followed(now), [], TODAY), NONE);
  assert.equal(datesAfterChange(now, followed(now), ['2026-12-27', '2026-12-29'], TODAY), null);
  assert.equal(datesAfterChange(now, { by: 'hand' }, [], TODAY), null, 'chosen dates never go');
  assert.equal(datesAfterChange(now, followed(d('2026-12-01', '2026-12-02')), [], TODAY), null, 'changed by hand since');
});

test('opened two days after the last moment, a journey gets its last day; a Trip Partner’s days count', () => {
  const on = d('2027-01-03');
  assert.deepEqual(datesOnOpening(on, followed(on), ['2027-01-03', '2027-01-07'], TODAY), d('2027-01-03', '2027-01-07'));
  assert.equal(datesOnOpening(on, followed(on), ['2027-01-03', '2027-01-09'], TODAY), null, 'yesterday: may go on');
  assert.equal(datesOnOpening(on, { by: 'hand' }, ['2027-01-03'], TODAY), null, 'left open by hand: you end it');
  const over = d('2026-12-27', '2026-12-29');
  assert.deepEqual(datesOnOpening(over, followed(over), ['2026-12-27', '2026-12-29', '2026-12-30'], TODAY), d('2026-12-27', '2026-12-30'));
  assert.equal(datesOnOpening(over, followed(over), ['2026-12-27', '2019-01-01'], TODAY), null, 'not one from years ago');
});

test('on a journey that ended lately, what is written now is from now', () => {
  const lately = d('2027-01-03', '2027-01-07');
  assert.equal(mayStillBeOn(lately, followed(lately), TODAY), true);
  assert.equal(mayStillBeOn(lately, { by: 'hand' }, TODAY), false);
  const long = d('2026-11-03', '2026-11-07');
  assert.equal(mayStillBeOn(long, followed(long), TODAY), false);
});

// On the phone's own database.
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
const dayAgo = (days: number) => { const at = ago(days); return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`; };
const moment = async (id: string, days: number) => {
  await add.moment(id);
  await phone.upsertEntry({ ...(await phone.getEntry(id))!, recorded_at: ago(days).toISOString() });
  return { id, at: ago(days).toISOString() };
};
const dates = async () => { const t = (await phone.getTrip('trip'))!; return [t.starts_on || null, t.ends_on || null]; };
/** An empty journey "trip", and nothing noted about its dates. */
async function start() {
  await tripDates.clearTripDates();
  await freshStart();
  if (!(await phone.getTrip('trip'))) await add.trip('trip');
  for (const m of (await phone.daysInTrip('trip')).moments) await phone.deleteEntry(m.id);
  await phone.updateTrip('trip', { starts_on: null, ends_on: null, status: 'active' });
}

test('on the phone: photos set the dates, more move them, Undo puts them back and leaves them alone', async () => {
  await start();
  const first = await tripDates.datesFollow('trip', [await moment('a', 9), await moment('b', 7)]);
  assert.equal(first?.kind, 'set');
  assert.match(first!.said, /^Dates set: /);
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(7)]);
  assert.equal((await phone.getTrip('trip'))?.sync_status, 'pending', 'backed up like any other change');
  const more = await tripDates.datesFollow('trip', [await moment('c', 5)]);
  assert.match(more!.said, /^Dates now /);
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(5)]);
  await more!.act();
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(7)]);
  assert.equal(await tripDates.datesFollow('trip', [await moment('d', 4)]), null);
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(7)], 'taken back once: left alone');
});

test('on the phone: a late Undo never throws away a newer change', async () => {
  await start();
  const news = await tripDates.datesFollow('trip', [await moment('a', 9)]);
  await phone.updateTrip('trip', { starts_on: '2026-10-01', ends_on: '2026-10-03' });
  await news!.act();
  assert.deepEqual(await dates(), ['2026-10-01', '2026-10-03']);
});

test('on the phone: pictures that don’t say when they were taken set no dates, and that is said', async () => {
  await start();
  const news = await tripDates.datesFollow('trip', [{ ...(await moment('chat', 0)), known: false }]);
  assert.match(news!.said, /don’t say when they were taken/);
  assert.deepEqual(await dates(), [null, null]);
  await tripDates.datesFollow('trip', [await moment('a', 9)]);
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(9)], 'also later they don’t count');
  await tripDates.datesAfterMoment('trip', 'chat', ago(8).toISOString());
  await moment('chat', 8);
  await tripDates.datesAfterMoment('trip', 'chat', ago(8).toISOString());
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(8)], 'with a time set by hand it does');
});

test('on the phone: two moments saved at the same time both count', async () => {
  await start();
  const [a, b] = [await moment('a', 9), await moment('b', 4)];
  await Promise.all([tripDates.datesFollow('trip', [a]), tripDates.datesFollow('trip', [b])]);
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(4)]);
});

test('on the phone: the last moment deleted, and it is a plan again', async () => {
  await start();
  await tripDates.datesFollow('trip', [await moment('a', 9), await moment('b', 7)]);
  await phone.deleteEntry('b');
  await tripDates.datesAfterMoment('trip', 'b', null);
  assert.deepEqual(await dates(), [dayAgo(9), dayAgo(9)]);
  await phone.deleteEntry('a');
  await tripDates.datesAfterMoment('trip', 'a', null);
  assert.deepEqual(await dates(), [null, null]);
});

test('on the phone: dates chosen by hand stay; taken away, they come from what is in the journey', async () => {
  await start();
  await phone.updateTrip('trip', { starts_on: dayAgo(10), ends_on: dayAgo(3) });
  await tripDates.datesByHand('trip', { starts_on: dayAgo(10), ends_on: dayAgo(3) });
  assert.equal(await tripDates.datesFollow('trip', [await moment('a', 9)]), null);
  assert.deepEqual(await dates(), [dayAgo(10), dayAgo(3)]);
  const offer = await tripDates.datesFollow('trip', [await moment('b', 12)]);
  assert.equal(offer?.kind, 'offer');
  assert.deepEqual(await dates(), [dayAgo(10), dayAgo(3)], 'only offered');
  await offer!.act();
  assert.deepEqual(await dates(), [dayAgo(12), dayAgo(3)]);
  await phone.updateTrip('trip', { starts_on: null, ends_on: null });
  await tripDates.datesByHand('trip', { starts_on: null, ends_on: null });
  assert.deepEqual(await dates(), [dayAgo(12), dayAgo(9)]);
});

test('on the phone: not for a Collection, nor in somebody else’s journey', async () => {
  await start();
  await phone.updateTrip('trip', { trip_type: 'collection' });
  assert.equal(await tripDates.datesFollow('trip', [await moment('a', 9)]), null);
  await phone.updateTrip('trip', { trip_type: 'solo' });
  const db = await phone.getDb();
  await db.runAsync("UPDATE trips SET my_role = 'partner' WHERE id = 'trip'");
  assert.equal(await tripDates.datesFollow('trip', [await moment('b', 9)]), null);
  assert.deepEqual(await dates(), [null, null]);
  await db.runAsync("UPDATE trips SET my_role = NULL WHERE id = 'trip'");
});

test('on the phone: opened later, a journey that went on has its last day; not while its route is recorded', async () => {
  await start();
  await tripDates.datesFollow('trip', [await moment('a', 6), await moment('b', 0)]);
  assert.deepEqual(await dates(), [dayAgo(6), null]);
  await moment('b', 3);
  const trip = (await phone.getTrip('trip'))!;
  assert.equal((await tripDates.datesUpToDate(trip, true)).ends_on || null, null);
  assert.equal((await tripDates.datesUpToDate(trip, false)).ends_on, dayAgo(3));
  assert.deepEqual(await dates(), [dayAgo(6), dayAgo(3)]);
});
