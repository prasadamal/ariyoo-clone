import assert from 'node:assert/strict';
import test from 'node:test';
import { collageGrid, coverLayoutToRemote, parseCoverLayout, pickedForYou, resolveCover, serializeCoverLayout } from '../coverLayout';

const photo = (id: string, recordedAt: string, addedAt = recordedAt) => ({ id, recordedAt, addedAt });
const photos = [
  photo('a1', '2026-12-05T08:00:00Z'),
  photo('a2', '2026-12-05T09:00:00Z'),
  photo('b1', '2026-12-06T05:49:00Z'),
  photo('b2', '2026-12-06T05:49:00Z', '2026-12-06T05:50:00Z'),
  photo('c1', '2026-12-07T10:00:00Z'),
  photo('c2', '2026-12-07T11:00:00Z'),
];

test('a saved cover reads back the same, and anything unreadable is "auto"', () => {
  assert.deepEqual(parseCoverLayout(serializeCoverLayout({ style: 'collage', media: ['a1', 'b1'] })), { style: 'collage', media: ['a1', 'b1'] });
  assert.deepEqual(parseCoverLayout(null), { style: 'auto', media: [] });
  assert.deepEqual(parseCoverLayout('not json'), { style: 'auto', media: [] });
  assert.deepEqual(parseCoverLayout({ style: 'poster', media: 'x' }), { style: 'auto', media: [] });
  // At most 5 photos, no repeats, no blanks.
  assert.deepEqual(parseCoverLayout({ style: 'collage', media: ['1', '1', '', 2, '3', '4', '5', '6', '7'] }).media, ['1', '3', '4', '5', '6']);
  // "Auto" never keeps old picks.
  assert.equal(serializeCoverLayout({ style: 'auto', media: ['a1'] }), '{"style":"auto","media":[]}');
});

test('the cloud gets the cover only once the phone has set one', () => {
  assert.equal(coverLayoutToRemote(null), undefined);
  assert.equal(coverLayoutToRemote(''), undefined);
  assert.deepEqual(coverLayoutToRemote('{"style":"photo","media":["b2"]}'), { style: 'photo', media: ['b2'] });
});

test('picked for you: the first photo of each day in date order, then the rest', () => {
  assert.deepEqual(pickedForYou(photos), ['a1', 'b1', 'c1', 'a2', 'b2', 'c2']);
  assert.deepEqual(pickedForYou([...photos].reverse()), ['a1', 'b1', 'c1', 'a2', 'b2', 'c2']);
  assert.deepEqual(pickedForYou([]), []);
});

test('auto is a collage of up to 5 when there are 2 or more photos, else the one photo', () => {
  assert.deepEqual(resolveCover({ style: 'auto', media: [] }, photos), { style: 'collage', ids: ['a1', 'b1', 'c1', 'a2', 'b2'] });
  assert.deepEqual(resolveCover({ style: 'auto', media: [] }, [photos[0]]), { style: 'photo', ids: ['a1'] });
  assert.deepEqual(resolveCover({ style: 'auto', media: [] }, []), { style: 'photo', ids: [] });
});

test('one photo and collage use the picks, skipping deleted ones', () => {
  assert.deepEqual(resolveCover({ style: 'photo', media: ['c2'] }, photos), { style: 'photo', ids: ['c2'] });
  assert.deepEqual(resolveCover({ style: 'photo', media: ['gone'] }, photos), { style: 'photo', ids: ['a1'] });
  assert.deepEqual(resolveCover({ style: 'collage', media: ['c2', 'gone', 'a2'] }, photos), { style: 'collage', ids: ['c2', 'a2'] });
  // A collage left with one pick falls back to picked for you.
  assert.deepEqual(resolveCover({ style: 'collage', media: ['c2', 'gone'] }, photos).ids, ['a1', 'b1', 'c1', 'a2', 'b2']);
  // A collage of a journey with one photo is that photo.
  assert.deepEqual(resolveCover({ style: 'collage', media: [] }, [photos[2]]), { style: 'photo', ids: ['b1'] });
});

test('every collage fills its grid exactly once', () => {
  for (let n = 1; n <= 5; n++) {
    const g = collageGrid(n);
    assert.equal(g.cells.length, n);
    const filled = new Map<string, number>();
    for (const c of g.cells) {
      for (let x = c.col; x < c.col + c.colSpan; x++) {
        for (let y = c.row; y < c.row + c.rowSpan; y++) filled.set(`${x},${y}`, (filled.get(`${x},${y}`) ?? 0) + 1);
      }
    }
    assert.equal(filled.size, g.cols * g.rows, `${n} photos cover the grid`);
    assert.ok([...filled.values()].every(v => v === 1), `${n} photos don't overlap`);
  }
  assert.equal(collageGrid(9).cells.length, 5);
  assert.equal(collageGrid(0).cells.length, 1);
});
