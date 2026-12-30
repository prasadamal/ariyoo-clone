import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PickedPhoto } from '../../features/trip/photoPicker';
import {
  addPhotos, addVoice, canBeOne, canBeSaved, canMove, changeMoment, dropAt, joinsWith, joinWithPrevious, leaveOut, momentSaved, movePhoto,
  onlyWhatIsHere, parseMomentSort, photoCount, rowKeys, showAsMany, showAsOne, shownMoments, sortFiles, startSort, timeOf, type BoxContent, type MomentSort,
} from '../momentSort';
import { comesInSeveral, fitsOneMoment, PAUSE_MINUTES, sortIntoMoments } from '../photoMoments';

/** 14 October 2026 on this phone's clock. */
const at = (clock: string, day = 14) => new Date(2026, 9, day, Number(clock.slice(0, 2)), Number(clock.slice(3))).toISOString();
const photo = (clock: string | null, day = 14): PickedPhoto => ({ uri: `file:///cache/${day}-${clock}.jpg`, takenAt: clock ? at(clock, day) : null });
const clip = (clock: string): PickedPhoto => ({ ...photo(clock), uri: `file:///cache/${clock}.mp4`, video: { durationMs: 4000, fileSize: 900_000, mimeType: 'video/mp4' } });
const clockOf = (iso: string | null) => (iso ? `${String(new Date(iso).getHours()).padStart(2, '0')}:${String(new Date(iso).getMinutes()).padStart(2, '0')}` : null);
const names = (list: readonly { uri: string }[]) => list.map(p => /-?([\d:]+|null)\.\w+$/.exec(p.uri)![1]);

const EMPTY: BoxContent = { text: '', mood: '', place: null, money: null, voices: [] };
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const DAY = ['10:30', '10:32', '10:34', '11:30', '11:32', '11:34', '12:00'];
const start = (photos = DAY.map(c => photo(c)), more: Partial<Parameters<typeof startSort>[1]> = {}) => {
  const newId = ids();
  return { newId, sort: startSort(photos, { inBox: 0, box: EMPTY, fallback: null, ...more }, newId) };
};
const look = (s: MomentSort) => shownMoments(s).map(m => `${clockOf(timeOf(m, s.fallback)) ?? 'now'}: ${names(m.photos).join(' ')}`);
const idOf = (s: MomentSort, clock: string) => shownMoments(s).flatMap(m => m.photos).find(p => names([p])[0] === clock)!.id;
const momentAt = (s: MomentSort, clock: string) => shownMoments(s).find(m => clockOf(timeOf(m, s.fallback)) === clock)!;
const voice = (id: string) => ({ id, uri: `file:///files/voice/${id}.m4a` });

test('10:30, 10:32, 10:34, then 11:30, 11:32, 11:34, then 12:00: three moments', () => {
  assert.deepEqual(look(start().sort), ['10:30: 10:30 10:32 10:34', '11:30: 11:30 11:32 11:34', '12:00: 12:00']);
  // In whatever order they were chosen.
  assert.deepEqual(look(start([...DAY].reverse().map(c => photo(c))).sort), look(start().sort));
  assert.equal(comesInSeveral(DAY.map(c => photo(c))), true);
});

test('a new moment starts after more than 20 minutes without a photo', () => {
  assert.equal(PAUSE_MINUTES, 20);
  assert.equal(sortIntoMoments([photo('10:00'), photo('10:20'), photo('10:40')]).length, 1);
  assert.equal(sortIntoMoments([photo('10:00'), photo('10:21')]).length, 2);
  // Midnight parts them too: the journal goes by days.
  assert.equal(sortIntoMoments([photo('23:55'), photo('00:05', 15)]).length, 2);
});

test('nothing is asked for photos of one stop, nor for one that does not say its time', () => {
  assert.equal(comesInSeveral([photo('10:30'), photo('10:34')]), false);
  assert.equal(comesInSeveral([photo('10:30'), photo(null), photo('10:34')]), false);
  assert.equal(comesInSeveral([photo(null), photo(null)]), false);
  assert.equal(comesInSeveral([]), false);
});

test('ten photos and three clips fill a moment: the next ones start another, none is dropped', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => photo(`10:${10 + i}`));
  assert.equal(fitsOneMoment(twelve), false);
  assert.deepEqual(sortIntoMoments(twelve).map(g => g.length), [10, 2]);
  assert.equal(comesInSeveral(twelve), true);
  assert.deepEqual(sortIntoMoments(['10:01', '10:02', '10:03', '10:04'].map(clip)).map(g => g.length), [3, 1]);
  assert.equal(canBeOne(start(twelve).sort), false);
});

test('photos without a time stay together, last, on the journey’s day or now', () => {
  const photos = [photo(null), ...DAY.map(c => photo(c)), photo(null)];
  assert.deepEqual(look(start(photos).sort).slice(-1), ['now: null null']);
  const { sort } = start(photos, { fallback: at('09:00', 16) });
  assert.deepEqual(look(sort).slice(-1), ['09:00: null null']);
});

test('what was in the moment box goes with its photos, else with the first moment', () => {
  const box: BoxContent = { text: 'Chai', mood: '😊 Great', place: { name: 'Triund', region: null, countryCode: 'IN' }, money: { amount: 240, category: 'food' }, voices: [voice('v1')] };
  const first = start(undefined, { box }).sort;
  assert.deepEqual(shownMoments(first).map(m => [m.text, m.mood, m.fromBox]), [['Chai', '😊 Great', true], ['', '', false], ['', '', false]]);
  // Two photos of 11:30 were in the box already.
  const second = start([photo('11:30'), photo('11:32'), photo('10:30'), photo('12:00')], { inBox: 2, box }).sort;
  assert.deepEqual(shownMoments(second).map(m => [m.text, m.voices.length, m.fromBox]), [['', 0, false], ['Chai', 1, true], ['', 0, false]]);
  assert.deepEqual(Object.keys(shownMoments(second)[1].photos[0]).sort(), ['id', 'takenAt', 'uri']);
  assert.equal(shownMoments(start().sort).some(m => m.fromBox), false, 'an empty box leaves nothing to clear');
});

test('a photo dragged to another moment: both keep their time', () => {
  const { sort, newId } = start();
  const moved = movePhoto(sort, idOf(sort, '10:30'), momentAt(sort, '11:30').id, newId);
  assert.deepEqual(look(moved), ['10:30: 10:32 10:34', '11:30: 10:30 11:30 11:32 11:34', '12:00: 12:00']);
  assert.equal(moved.touched, true);
  assert.deepEqual(look(sort), look(start().sort), 'the sort before is untouched, for Undo');
});

test('dropped between two moments: a moment of its own, at the time it was taken', () => {
  const { sort, newId } = start();
  const moved = movePhoto(sort, idOf(sort, '10:34'), 'new', newId);
  assert.deepEqual(look(moved), ['10:30: 10:30 10:32', '10:34: 10:34', '11:30: 11:30 11:32 11:34', '12:00: 12:00']);
  assert.equal(movePhoto(sort, idOf(sort, '12:00'), 'new', newId), sort, 'it is alone already');
  // One without a time takes that of the moment it leaves.
  const some = start([photo('10:30'), photo('12:00')]);
  const held = addPhotos(some.sort, momentAt(some.sort, '12:00').id, [photo(null)], some.newId).sort;
  assert.deepEqual(look(movePhoto(held, idOf(held, 'null'), 'new', some.newId)), ['10:30: 10:30', '12:00: 12:00', '12:00: null']);
});

test('the last photo leaves: the moment goes, unless something is written or added', () => {
  const { sort, newId } = start();
  const [first, , last] = shownMoments(sort);
  assert.deepEqual(look(movePhoto(sort, idOf(sort, '12:00'), first.id, newId)), ['10:30: 10:30 10:32 10:34 12:00', '11:30: 11:30 11:32 11:34']);
  const written = changeMoment(sort, last.id, { text: 'At the top' });
  assert.deepEqual(look(movePhoto(written, idOf(written, '12:00'), first.id, newId)).at(-1), '12:00: ');
  // A mood alone is no moment.
  const felt = changeMoment(sort, last.id, { mood: '😮 Wow' });
  assert.equal(shownMoments(movePhoto(felt, idOf(felt, '12:00'), first.id, newId)).length, 2);
});

test('a full moment takes no more', () => {
  const { sort, newId } = start([...Array.from({ length: 10 }, (_, i) => photo(`10:${10 + i}`)), photo('12:00')]);
  const [full] = shownMoments(sort);
  assert.equal(canMove(sort, idOf(sort, '12:00'), full.id), false);
  assert.equal(movePhoto(sort, idOf(sort, '12:00'), full.id, newId), sort);
  assert.equal(joinsWith(sort, shownMoments(sort)[1].id), null);
});

test('two moments joined: the earlier one’s time, everything written and added', () => {
  const { sort, newId } = start();
  const [a, b, c] = shownMoments(sort);
  let s = changeMoment(sort, a.id, { text: 'On the road', money: { amount: 100.1, category: 'transport' } });
  s = changeMoment(s, b.id, { text: 'Up we go', mood: '🔥 Epic', money: { amount: 50.2, category: 'transport' }, voices: [voice('v1')] });
  assert.equal(joinsWith(s, a.id), null, 'nothing before the first');
  s = joinWithPrevious(s, b.id, newId);
  assert.deepEqual(look(s), ['10:30: 10:30 10:32 10:34 11:30 11:32 11:34', '12:00: 12:00']);
  const [ab] = shownMoments(s);
  assert.deepEqual([ab.id, ab.text, ab.mood, ab.money, ab.voices.length], [a.id, 'On the road\nUp we go', '🔥 Epic', { amount: 150.3, category: 'transport' }, 1]);
  // Of two kinds of money neither fits the sum.
  s = joinWithPrevious(changeMoment(s, c.id, { money: { amount: 9.7, category: 'food' } }), c.id, newId);
  assert.deepEqual(shownMoments(s)[0].money, { amount: 160, category: 'other' });
});

test('just one moment, and back: nothing is lost either way', () => {
  const { sort, newId } = start();
  const s = changeMoment(sort, momentAt(sort, '11:30').id, { text: 'Up we go' });
  let one = showAsOne(s, newId);
  assert.deepEqual(look(one), [`10:30: ${DAY.join(' ')}`]);
  assert.equal(shownMoments(one)[0].text, 'Up we go');
  assert.deepEqual(look(showAsMany(one)), look(s));
  // Added while it was one: a voice note, a mood, a photo taken at 11:40.
  one = addVoice(one, shownMoments(one)[0].id, voice('v9'));
  one = changeMoment(one, shownMoments(one)[0].id, { mood: '😌 Calm' });
  one = addPhotos(one, shownMoments(one)[0].id, [photo('11:40')], newId).sort;
  const back = showAsMany(one);
  assert.deepEqual(look(back), ['10:30: 10:30 10:32 10:34', '11:30: 11:30 11:32 11:34 11:40', '12:00: 12:00']);
  assert.deepEqual(shownMoments(back).map(m => [m.text, m.mood, m.voices.length]), [['', '😌 Calm', 1], ['Up we go', '', 0], ['', '', 0]]);
  assert.equal(photoCount(showAsOne(back, newId)), 8);
  assert.equal(shownMoments(showAsOne(back, newId))[0].voices.length, 1, 'not twice');
  // Changed by hand since: the one is made anew.
  assert.equal(photoCount(showAsOne(leaveOut(back, idOf(back, '12:00')), newId)), 7);
});

test('a photo left out is gone from both ways', () => {
  const { sort, newId } = start([photo('10:30'), photo('12:00')]);
  const s = leaveOut(showAsOne(sort, newId), idOf(sort, '12:00'));
  assert.deepEqual([look(s), look(showAsMany(s))], [['10:30: 10:30'], ['10:30: 10:30']]);
  assert.deepEqual(shownMoments(leaveOut(s, idOf(s, '10:30'))), []);
});

test('more photos for one moment: as many as fit, and how many did not', () => {
  const { sort, newId } = start();
  const more = addPhotos(sort, momentAt(sort, '10:30').id, Array.from({ length: 9 }, (_, i) => photo(`10:${40 + i}`)), newId);
  assert.equal(more.left, 2);
  assert.equal(shownMoments(more.sort)[0].photos.length, 10);
});

test('saved one by one: the ones that are left keep their ids', () => {
  const { sort, newId } = start();
  const [a, b, c] = shownMoments(sort);
  const s = momentSaved(sort, a.id);
  assert.deepEqual(shownMoments(s).map(m => m.id), [b.id, c.id]);
  assert.deepEqual(shownMoments(momentSaved(showAsOne(sort, newId), 'any')), []);
  assert.deepEqual([canBeSaved(a), canBeSaved({ ...a, photos: [] }), canBeSaved({ ...a, photos: [], text: ' x ' })], [true, false, true]);
});

test('where the finger lets go', () => {
  const { sort } = start();
  const [a, b, c] = shownMoments(sort);
  const rows = rowKeys(shownMoments(sort)).map(key => ({ key, height: key.startsWith('gap') ? 44 : 180 }));
  assert.deepEqual(rows.map(r => r.key), [`moment:${a.id}`, `gap:${b.id}`, `moment:${b.id}`, `gap:${c.id}`, `moment:${c.id}`, 'gap:']);
  const mine = idOf(sort, '10:32');
  assert.equal(dropAt(sort, mine, 90, rows), null, 'back where it was');
  assert.deepEqual(dropAt(sort, mine, 200, rows), { row: `gap:${b.id}`, to: 'new' });
  assert.deepEqual(dropAt(sort, mine, 300, rows), { row: `moment:${b.id}`, to: b.id });
  assert.deepEqual(dropAt(sort, mine, 640, rows), { row: 'gap:', to: 'new' });
  assert.equal(dropAt(sort, mine, 5000, rows), null);
  assert.equal(dropAt(sort, mine, -3, rows), null);
  assert.equal(dropAt(sort, idOf(sort, '12:00'), 200, rows), null, 'alone already');
});

test('kept on the phone and brought back; broken parts are left out', () => {
  const { sort, newId } = start();
  const kept = { ...showAsOne(changeMoment(sort, shownMoments(sort)[0].id, { text: 'Chai', voices: [voice('v1')] }), newId), picking: { source: 'camera' as const, momentId: 'id1' } };
  assert.deepEqual(parseMomentSort(JSON.stringify({ ...kept, savedAt: 5 })), { ...kept, savedAt: 5 });
  for (const raw of [null, '', '{', '[]', '{}', '{"moments":[]}', '{"moments":[{"id":"x"}]}']) assert.equal(parseMomentSort(raw), null, String(raw));
  const back = parseMomentSort(JSON.stringify({ single: true, picking: { source: 'elsewhere' }, moments: [{ id: 'a', expenseId: 'e', photos: [{ uri: 'x' }, { uri: 'y', id: 'p' }], money: { amount: '3' }, voices: [{}] }] }))!;
  assert.deepEqual([back.single, back.picking, back.moments[0].photos.length, back.moments[0].money, back.moments[0].voices], [false, null, 1, null, []]);
  assert.equal(new Set(sortFiles(kept)).size, 8);
});

test('files the phone has thrown away meanwhile are left out, and counted', () => {
  const { sort } = start([photo('10:30'), photo('12:00')]);
  assert.deepEqual(onlyWhatIsHere(sort, () => true), { sort, missing: 0 });
  const some = onlyWhatIsHere(sort, uri => uri.includes('10:30'));
  assert.deepEqual([look(some.sort!), some.missing], [['10:30: 10:30'], 1]);
  assert.deepEqual(onlyWhatIsHere(sort, () => false), { sort: null, missing: 2 });
});
