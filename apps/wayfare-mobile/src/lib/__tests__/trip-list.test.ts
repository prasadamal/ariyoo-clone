import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTripFilter, chipKind, featuredTrips, homeTiles, opensNewestFirst, pickNextUp, recentFirst, statusCounts, statusTrips, tileCount, tripStatus } from '../tripList';

const today = new Date('2026-11-22T10:00:00');
const trip = (id: string, starts_on: string | null, ends_on: string | null = starts_on, status = 'active') => ({ id, starts_on, ends_on, status });
const trips = [
  trip('past', '2026-10-01', '2026-10-05'),
  trip('now', '2026-11-20', '2026-11-25'),
  trip('soon', '2026-11-30'),
  trip('later', '2027-01-10'),
  trip('done', '2026-11-28', '2026-11-29', 'completed'),
];

test('the journey on top is the current or soonest one, never a completed one', () => {
  assert.equal(pickNextUp(trips, today)?.id, 'now');
  assert.equal(pickNextUp(trips.filter(t => t.id !== 'now'), today)?.id, 'soon');
  assert.equal(pickNextUp([trip('past', '2026-01-01')], today), null);
});

test('the list below never repeats the journey on top', () => {
  assert.deepEqual(applyTripFilter(trips, 'all', 'now', today).map(t => t.id), ['past', 'soon', 'later', 'done']);
  assert.deepEqual(applyTripFilter(trips, 'upcoming', 'now', today).map(t => t.id), ['soon', 'later']);
  assert.deepEqual(applyTripFilter(trips, 'past', 'now', today).map(t => t.id), ['past', 'done']);
});

test('three featured tiles: on the road, next up, most recently finished', () => {
  const today = new Date(2026, 10, 24);
  const t = (id: string, s: string | null, e: string | null, status = 'active', updated_at = '2026-11-01T00:00:00Z') => ({ id, status, starts_on: s, ends_on: e, updated_at });
  const trips = [
    t('past-old', '2026-01-02', '2026-01-05'),
    t('past-new', '2026-10-01', '2026-10-04'),
    t('done-early', '2026-12-20', '2026-12-22', 'completed'),
    t('now', '2026-11-23', '2026-11-26'),
    t('soon', '2026-11-30', '2026-11-30'),
    t('later', '2027-01-10', '2027-01-12'),
    t('plan', null, null),
  ];
  const f = featuredTrips(trips, today);
  assert.equal(f.ongoing?.id, 'now');
  assert.equal(f.upcoming?.id, 'soon', 'dated trips before undated plans');
  assert.equal(f.completed?.id, 'done-early', 'marked completed counts as done');
  assert.equal(tripStatus(t('x', null, null), today), 'upcoming');
  assert.deepEqual(featuredTrips([t('plan', null, null)], today), { ongoing: null, upcoming: trips[6], completed: null });
  assert.deepEqual(recentFirst(trips).map(x => x.id), ['later', 'done-early', 'soon', 'now', 'plan', 'past-new', 'past-old']);
});

test('status counts group every journey once', () => {
  const today = new Date('2026-11-23T10:00:00');
  const trips = [
    { id: 'a', status: 'active', starts_on: '2026-11-22', ends_on: '2026-11-26' },
    { id: 'b', status: 'active', starts_on: '2026-12-15', ends_on: '2026-12-22' },
    { id: 'c', status: 'active', starts_on: null, ends_on: null },
    { id: 'd', status: 'completed', starts_on: '2026-03-12', ends_on: '2026-03-16' },
    { id: 'e', status: 'active', starts_on: '2026-01-01', ends_on: '2026-01-03' },
  ];
  assert.deepEqual(statusCounts(trips, today), { ongoing: 1, upcoming: 2, completed: 2 });
});

test('a group list: upcoming soonest first (undated plans last), completed newest first', () => {
  const today = new Date('2026-11-23T10:00:00');
  const trips = [
    { id: 'late', status: 'active', starts_on: '2027-02-01', ends_on: '2027-02-05' },
    { id: 'plan', status: 'active', starts_on: null, ends_on: null, updated_at: '2026-11-01' },
    { id: 'soon', status: 'active', starts_on: '2026-12-15', ends_on: '2026-12-22' },
    { id: 'old', status: 'completed', starts_on: '2026-03-12', ends_on: '2026-03-16' },
    { id: 'recent', status: 'completed', starts_on: '2026-10-01', ends_on: '2026-10-05' },
  ];
  assert.deepEqual(statusTrips(trips, 'upcoming', today).map(t => t.id), ['soon', 'late', 'plan']);
  assert.deepEqual(statusTrips(trips, 'completed', today).map(t => t.id), ['recent', 'old']);
});

test('a journey tile has a count when it has dates (to go, day of, length); none without dates', () => {
  const today = new Date(2026, 10, 24);
  const t = (starts_on: string | null, ends_on: string | null, status = 'planned') => ({ id: 'x', status, starts_on, ends_on });
  assert.deepEqual(tileCount(t('2026-12-01', '2026-12-05'), today), { value: '7', caption: 'days to go' });
  assert.deepEqual(tileCount(t('2026-11-25', null), today), { value: '1', caption: 'day to go' });
  assert.equal(tileCount(t(null, null), today), null);
  assert.deepEqual(tileCount(t('2026-11-22', '2026-11-26'), today), { value: 'Day 3', caption: 'of 5' });
  assert.deepEqual(tileCount(t('2026-11-01', '2026-11-05'), today), { value: '5', caption: 'day trip' });
  assert.deepEqual(tileCount(t('2026-11-01', null, 'completed'), today), { value: '1', caption: 'day trip' });
  // Marked complete before its dates: still the planned length.
  assert.deepEqual(tileCount(t('2026-12-01', '2026-12-03', 'completed'), today), { value: '3', caption: 'day trip' });
  assert.equal(tileCount(t(null, null, 'completed'), today), null);
});

test('open-ended journeys stay on the road from the start until you end them', () => {
  const now = new Date('2026-11-28T10:00:00');
  const open = { id: 'o', status: 'active', starts_on: '2026-11-20', ends_on: null };
  assert.equal(tripStatus(open, now), 'ongoing');
  assert.equal(tripStatus({ ...open, starts_on: '2026-12-05' }, now), 'upcoming');
  assert.equal(tripStatus({ ...open, status: 'completed' }, now), 'completed');
  assert.deepEqual(tileCount(open, now), { value: 'Day 9', caption: 'on the road' });
});

test('home tiles: nothing is grouped while every journey fits', () => {
  const today = new Date(2026, 10, 24);
  const t = (id: string, s: string, e: string, status = 'active') => ({ id, status, starts_on: s, ends_on: e, updated_at: null });
  const done1 = t('d1', '2026-10-01', '2026-10-05'), done2 = t('d2', '2026-11-01', '2026-11-03');
  const up1 = t('u1', '2026-12-10', '2026-12-12'), up2 = t('u2', '2027-01-10', '2027-01-12');
  const now = t('n', '2026-11-20', '2026-11-28');
  // 3 journeys, 2 of them done: three tiles, no group.
  assert.deepEqual(homeTiles([done1, done2, up1], 3, today).map(x => [x.trip.id, x.count]), [['u1', 1], ['d2', 1], ['d1', 1]]);
  // 2 coming up: both shown.
  assert.deepEqual(homeTiles([up1, up2], 3, today).map(x => [x.trip.id, x.count]), [['u1', 1], ['u2', 1]]);
  // 4 journeys (2 done, 2 coming up): the finished ones fold into one tile, the other two stay.
  assert.deepEqual(homeTiles([done1, done2, up1, up2], 3, today).map(x => [x.trip.id, x.count]), [['u1', 1], ['u2', 1], ['d2', 2]]);
  // A bigger screen with room for 4: all four on their own.
  assert.equal(homeTiles([done1, done2, up1, up2], 4, today).every(x => x.count === 1), true);
  // Still too many after folding the finished ones: the coming-up ones fold too.
  const up3 = t('u3', '2027-02-10', '2027-02-12');
  assert.deepEqual(homeTiles([done1, done2, up1, up2, up3, now], 3, today).map(x => [x.trip.id, x.count]), [['n', 1], ['u1', 3], ['d2', 2]]);
  // A pinned journey leads its group's tile.
  assert.equal(homeTiles([done1, done2, up1, up2], 3, today, ['d1'])[2].trip.id, 'd1');
  // Three on the road and one coming up: still three tiles. One on the road on its own, the other two
  // share a tile, the one coming up has its own.
  const now2 = t('n2', '2026-11-22', '2026-11-26'), now3 = t('n3', '2026-11-23', '2026-11-25');
  assert.deepEqual(homeTiles([now3, up1, now, now2], 3, today).map(x => [x.trip.id, x.count]), [['n', 1], ['n2', 2], ['u1', 1]]);
  // Pinning picks which one keeps its own tile.
  assert.equal(homeTiles([now3, up1, now, now2], 3, today, ['n3'])[0].trip.id, 'n3');
  // Five finished journeys: two on their own, the other three share the last tile.
  const done = [1, 2, 3, 4, 5].map(i => t('c' + i, `2026-0${i}-01`, `2026-0${i}-03`));
  assert.deepEqual(homeTiles(done, 3, today).map(x => [x.trip.id, x.count]), [['c5', 1], ['c4', 1], ['c3', 3]]);
});

test('a Collection journey says Collection in place of On Going or Coming Soon; Completed stays; dates change nothing else', () => {
  const col = (starts_on: string | null, status = 'active') => ({ ...trip('c', starts_on, starts_on ? '2026-11-25' : null), status, trip_type: 'collection' });
  // No dates: still grouped as coming up, but its chip says Collection.
  assert.equal(tripStatus(col(null), today), 'upcoming');
  assert.equal(chipKind(col(null), tripStatus(col(null), today)), 'collection');
  // On the road by its dates: still grouped as ongoing, chip says Collection.
  assert.equal(tripStatus(col('2026-11-20'), today), 'ongoing');
  assert.equal(chipKind(col('2026-11-20'), 'ongoing'), 'collection');
  // Marked complete: Completed.
  assert.equal(chipKind(col(null, 'completed'), 'completed'), 'completed');
  // No dates alone never makes a collection.
  const plain = { ...trip('p', null), trip_type: 'city' };
  assert.equal(chipKind(plain, tripStatus(plain, today)), 'upcoming');
});

test('on the road the newest moment is on top, once it is over the first day; a chosen order goes before both', () => {
  const now = new Date(2027, 0, 2, 12);
  const trip = (starts_on: string | null, ends_on: string | null, status = 'active') => ({ id: 'x', title: 'x', status, starts_on, ends_on });
  const goesOn = trip('2026-12-30', null);
  const isOver = trip('2026-12-10', '2026-12-14');
  for (const t of [goesOn, trip('2026-12-30', '2027-01-02'), trip('2027-02-01', '2027-02-05'), trip(null, null)]) assert.equal(opensNewestFirst(t, null, now), true);
  for (const t of [isOver, trip('2026-12-30', null, 'completed')]) assert.equal(opensNewestFirst(t, null, now), false);
  for (const t of [goesOn, isOver]) {
    assert.equal(opensNewestFirst(t, 'newest', now), true);
    assert.equal(opensNewestFirst(t, 'oldest', now), false);
  }
});
