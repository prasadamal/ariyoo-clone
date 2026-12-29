import assert from 'node:assert/strict';
import test from 'node:test';
import { heldClips, linkParts, originalsToReadAgain, sharedMedia, sharedOriginals, sharedText, shareTargets } from '../shareInRules';

test('shared text keeps the words, adds the page title before a bare link', () => {
  assert.equal(sharedText({ text: 'Look at this cafe https://x.com/a', webUrl: 'https://x.com/a' }), 'Look at this cafe https://x.com/a');
  assert.equal(sharedText({ text: 'https://insta.com/reel/1', webUrl: 'https://insta.com/reel/1', meta: { title: 'Goa sunset' } }), 'Goa sunset\nhttps://insta.com/reel/1');
  assert.equal(sharedText({}), '');
});

test('only photos and clips come along', () => {
  const files = [{ path: 'a.jpg', mimeType: 'image/jpeg' }, { path: 'b.mp4', mimeType: 'video/mp4' }, { path: 'c.pdf', mimeType: 'application/pdf' }];
  assert.deepEqual(sharedMedia({ files }, true).map(f => f.path), ['a.jpg', 'b.mp4']);
  // Video on hold: only the photo comes through, and the clip is counted so the screen can say so.
  assert.deepEqual(sharedMedia({ files }, false).map(f => f.path), ['a.jpg']);
  assert.equal(heldClips({ files }, false), 1);
  assert.equal(heldClips({ files }, true), 0);
});

test('two photos with the same file name, and names an address can not carry, are read again from the app that shares them', () => {
  // What the phone reports, and what the library makes of it (expo-share-intent 8.0.1, parseShareIntent).
  const cache = '/data/user/0/app.ariyoo.wayfare/cache/';
  const report = (...names: string[]) => names.map((name, i) => ({ contentUri: `content://gallery/${i + 1}`, filePath: cache + name, fileName: name, mimeType: 'image/jpeg' }));
  const handedOn = (files: { filePath: string }[]) => files.map(f => ({ path: `file://${f.filePath}`, mimeType: 'image/jpeg' }));
  const again = (...names: string[]) => originalsToReadAgain(handedOn(report(...names)), sharedOriginals({ files: report(...names), type: 'file' }));

  assert.deepEqual(again('IMG_1.jpg', 'IMG_2.jpg', 'Ünal 3 (1).jpg'), [null, null, null], 'the usual share is left alone');
  assert.deepEqual(again('image.jpg', 'IMG_2.jpg', 'image.jpg'), ['content://gallery/1', null, 'content://gallery/3']);
  assert.deepEqual(again('50% off.jpg', 'trip #1.jpg', 'why?.jpg', 'a+b & c.jpg'), ['content://gallery/1', 'content://gallery/2', 'content://gallery/3', null]);

  // One shared photo comes with a second, empty entry; text comes without files; an older report is not this share's.
  assert.equal(sharedOriginals({ files: [report('a.jpg')[0], ['type', 'file']] }).length, 1);
  assert.deepEqual(sharedOriginals({ text: 'hello', type: 'text' }), []);
  assert.deepEqual(sharedOriginals(undefined), []);
  assert.deepEqual(originalsToReadAgain(handedOn(report('a.jpg', 'a.jpg')), sharedOriginals({ files: report('b.jpg') })), [null, null]);
  assert.deepEqual(originalsToReadAgain(handedOn(report('a.jpg', 'a.jpg')), sharedOriginals({ files: report('b.jpg', 'c.jpg') })), [null, null]);
  // No copy at all: the library hands on the original's own address, which works as it is.
  assert.deepEqual(originalsToReadAgain([{ path: 'content://gallery/1' }], [{ contentUri: 'content://gallery/1', filePath: null }]), [null]);
});

test('journeys you are on come first, then upcoming, then finished, everyday last', () => {
  const today = new Date('2026-11-28T10:00:00');
  const t = (id: string, starts_on: string | null, ends_on: string | null, extra = {}) => ({ id, title: id, status: 'active', starts_on, ends_on, ...extra });
  const order = shareTargets(
    [t('done', '2026-10-01', '2026-10-05'), t('everyday', null, null, { trip_type: 'everyday' }), t('later', '2027-02-01', '2027-02-03'), t('now', '2026-11-27', '2026-11-30'), t('soon', '2026-12-05', '2026-12-06'), t('done2', '2026-11-01', '2026-11-03')],
    today
  ).map(x => x.id);
  assert.deepEqual(order, ['now', 'soon', 'later', 'done2', 'done', 'everyday']);
});

test('links in notes are tappable, punctuation after them is not', () => {
  assert.deepEqual(linkParts('Hotel: https://maps.app/x. Code 4512'), [{ text: 'Hotel: ' }, { text: 'https://maps.app/x', url: 'https://maps.app/x' }, { text: '. Code 4512' }]);
  assert.deepEqual(linkParts('javascript:alert(1) no link'), [{ text: 'javascript:alert(1) no link' }]);
});
