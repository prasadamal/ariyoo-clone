import assert from 'node:assert/strict';
import test from 'node:test';
import { canMovePhoto, collageGrid, coverFrames, coverLayoutToRemote, MAX_ZOOM, movedPoint, parseCoverLayout, PHOTO_POINT, photoPlace, pickedForYou, pointOf, resolveCover, serializeCoverLayout, withCoverPoints, zoomedPoint, type CoverPoint } from '../coverLayout';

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

test('where a photo sits is kept for the cover’s own photos only, and goes to the cloud and back', () => {
  const focus = { a1: { x: 50, y: 10 }, b1: { x: 0, y: 100 }, gone: { x: 1, y: 1 } };
  const saved = serializeCoverLayout({ style: 'collage', media: ['a1', 'b1', 'c1'], focus });
  assert.equal(saved, '{"style":"collage","media":["a1","b1","c1"],"focus":{"a1":[50,10],"b1":[0,100]}}');
  const back = parseCoverLayout(JSON.stringify(coverLayoutToRemote(saved)));
  assert.deepEqual(back.focus, { a1: { x: 50, y: 10 }, b1: { x: 0, y: 100 } });
  assert.deepEqual([pointOf(back, 'b1'), pointOf(back, 'c1'), pointOf(back, null)], [{ x: 0, y: 100 }, PHOTO_POINT, PHOTO_POINT]);
  // A gallery photo: by its file's name. A photo put back where every photo starts needs no note.
  assert.equal(serializeCoverLayout({ style: 'auto', media: ['a1'], focus: { 'x.jpg': { x: 50, y: 0 } } }), '{"style":"auto","media":[],"focus":{"x.jpg":[50,0]}}');
  assert.equal(serializeCoverLayout({ style: 'photo', media: ['a1'], focus: { a1: PHOTO_POINT } }), '{"style":"photo","media":["a1"]}');
  // What can't be read is left out; too far is brought back to the edge.
  assert.deepEqual(parseCoverLayout({ style: 'photo', media: ['a'], focus: { a: [120, -4], b: ['1', 2], c: null, d: [1] } }).focus, { a: { x: 100, y: 0 } });
  assert.equal(parseCoverLayout({ style: 'photo', media: ['a'], focus: 'top' }).focus, undefined);
  // The cloud takes at most 1024 bytes: five long ids, all moved, stay well below.
  const ids = Array.from({ length: 5 }, (_, i) => `${i}0000000-0000-4000-8000-000000000000`);
  assert.ok(serializeCoverLayout({ style: 'collage', media: ids, focus: Object.fromEntries(ids.map(id => [id, { x: 100, y: 100 }])) }).length < 600);
});

test('a photo follows the finger and stops at its edges', () => {
  const frame = { width: 300, height: 200 };
  const tall = { width: 900, height: 1200 }; // drawn 300 × 400: half of it is outside the frame
  assert.deepEqual(movedPoint({ x: 50, y: 50 }, { dx: 0, dy: 50 }, frame, tall), { x: 50, y: 25 }, 'pulled down, its top comes nearer');
  assert.deepEqual(movedPoint({ x: 50, y: 50 }, { dx: 80, dy: -50 }, frame, tall), { x: 50, y: 75 }, 'nothing is hidden at its sides');
  assert.deepEqual(movedPoint({ x: 50, y: 25 }, { dx: 0, dy: 900 }, frame, tall), { x: 50, y: 0 });
  assert.deepEqual(movedPoint({ x: 50, y: 25 }, { dx: 0, dy: -900 }, frame, tall), { x: 50, y: 100 });
  const wide = { width: 1600, height: 400 }; // drawn 800 × 200
  assert.deepEqual(movedPoint({ x: 50, y: 25 }, { dx: 100, dy: 30 }, frame, wide), { x: 30, y: 25 });
  assert.ok(canMovePhoto(frame, tall) && canMovePhoto(frame, wide));
  // The same shape as its frame, or not loaded yet: the page scrolls as ever.
  assert.ok(!canMovePhoto(frame, { width: 1500, height: 1000 }));
  assert.ok(!canMovePhoto(frame, { width: 0, height: 0 }) && !canMovePhoto({ width: 0, height: 0 }, tall));
  assert.deepEqual(movedPoint(PHOTO_POINT, { dx: 9, dy: 9 }, frame, { width: 0, height: 0 }), PHOTO_POINT);
});

test('a cropped photo is kept with its size, and an older Wayfare still reads where it sits', () => {
  const saved = serializeCoverLayout({ style: 'photo', media: ['a1'], focus: { a1: { x: 20, y: 30.5, zoom: 1.5 } } });
  assert.equal(saved, '{"style":"photo","media":["a1"],"focus":{"a1":[20,30.5,1.5]}}');
  assert.deepEqual(parseCoverLayout(JSON.stringify(coverLayoutToRemote(saved))).focus, { a1: { x: 20, y: 30.5, zoom: 1.5 } });
  // Only made larger, where it always was: that is kept too. Not larger, or nothing that can be read: as before.
  assert.match(serializeCoverLayout({ style: 'photo', media: ['a1'], focus: { a1: { ...PHOTO_POINT, zoom: 2 } } }), /"a1":\[50,15,2\]/);
  assert.deepEqual(parseCoverLayout({ style: 'photo', media: ['a'], focus: { a: [1, 2, 1], b: [1, 2, 'x'], c: [1, 2, 99] } }).focus, { a: { x: 1, y: 2 }, b: { x: 1, y: 2 }, c: { x: 1, y: 2, zoom: MAX_ZOOM } });
  // The cloud takes at most 1024 bytes.
  const ids = Array.from({ length: 5 }, (_, i) => `${i}0000000-0000-4000-8000-000000000000`);
  assert.ok(serializeCoverLayout({ style: 'collage', media: ids, focus: Object.fromEntries(ids.map(id => [id, { x: 99.9, y: 99.9, zoom: 2.99 }])) }).length < 700);
});

test('cropping keeps the middle where it is and never shows an empty edge', () => {
  const frame = { width: 300, height: 200 };
  const tall = { width: 900, height: 1200 };
  const middle = (p: CoverPoint) => {
    const at = photoPlace(p, frame, tall);
    return [(frame.width / 2 - at.left) / at.width, (frame.height / 2 - at.top) / at.height].map(n => Math.round(n * 100) / 100);
  };
  const start = { x: 50, y: 50 };
  const closer = zoomedPoint(start, 2, frame, tall);
  assert.deepEqual(closer, { x: 50, y: 50, zoom: 2 });
  const aside = movedPoint(closer, { dx: 60, dy: -80 }, frame, tall);
  assert.deepEqual(aside, { x: 30, y: 63.3, zoom: 2 }, 'larger, it also moves sideways');
  assert.deepEqual(middle(zoomedPoint(aside, 2.5, frame, tall)), middle(aside));
  // Out again, near an edge: it stops there. No larger than its frame lets it, no smaller.
  assert.deepEqual(zoomedPoint({ x: 0, y: 0, zoom: 3 }, 1, frame, tall), { x: 0, y: 0 });
  assert.equal(zoomedPoint(start, 40, frame, tall).zoom, MAX_ZOOM);
  assert.equal(zoomedPoint(aside, 0.2, frame, tall).zoom, undefined);
  for (const x of [0, 37, 100]) for (const zoom of [1, 1.7, 3]) {
    const at = photoPlace({ x, y: x, zoom }, frame, tall);
    assert.ok(at.left <= 0 && at.top <= 0 && at.left + at.width >= frame.width - 1e-9 && at.top + at.height >= frame.height - 1e-9, `covers its frame at ${x}, ${zoom}`);
  }
  assert.ok(canMovePhoto(frame, { width: 1500, height: 1000 }, 1.2), 'the same shape as its frame can be moved once it is larger');
  assert.deepEqual(coverFrames(3, { width: 300, height: 200 }), [{ width: 200, height: 200 }, { width: 100, height: 100 }, { width: 100, height: 100 }]);
});

test('cropping in the form changes only where the photos sit', () => {
  const at = { x: 10, y: 20, zoom: 2 };
  assert.deepEqual(parseCoverLayout(withCoverPoints(null, { a1: at })), { style: 'auto', media: [], focus: { a1: at } }, 'a cover never chosen stays "auto"');
  const collage = '{"style":"collage","media":["a1","b1"],"focus":{"b1":[1,2],"a1":[3,4]}}';
  assert.deepEqual(parseCoverLayout(withCoverPoints(collage, { a1: at })), { style: 'collage', media: ['a1', 'b1'], focus: { a1: at, b1: { x: 1, y: 2 } } });
  // Its photo is gone and another shows in its place: that one is written down.
  assert.deepEqual(parseCoverLayout(withCoverPoints('{"style":"photo","media":["gone"]}', { a1: at })), { style: 'photo', media: ['a1'], focus: { a1: at } });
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
