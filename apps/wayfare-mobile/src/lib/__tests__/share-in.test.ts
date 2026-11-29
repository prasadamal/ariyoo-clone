import assert from 'node:assert/strict';
import test from 'node:test';
import { appendNote, heldClips, linkParts, sharedMedia, sharedText, shareTargets } from '../shareInRules';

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

test('journeys you are on come first, then upcoming, then finished, everyday last', () => {
  const today = new Date('2026-11-28T10:00:00');
  const t = (id: string, starts_on: string | null, ends_on: string | null, extra = {}) => ({ id, title: id, status: 'active', starts_on, ends_on, ...extra });
  const order = shareTargets(
    [t('done', '2026-10-01', '2026-10-05'), t('everyday', null, null, { trip_type: 'everyday' }), t('later', '2027-02-01', '2027-02-03'), t('now', '2026-11-27', '2026-11-30'), t('soon', '2026-12-05', '2026-12-06'), t('done2', '2026-11-01', '2026-11-03')],
    today
  ).map(x => x.id);
  assert.deepEqual(order, ['now', 'soon', 'later', 'done2', 'done', 'everyday']);
});

test('notes stack with a blank line between them', () => {
  assert.equal(appendNote(null, ' Door code 4512 '), 'Door code 4512');
  assert.equal(appendNote('Wifi: goa123\n', 'Door code 4512'), 'Wifi: goa123\n\nDoor code 4512');
});

test('links in notes are tappable, punctuation after them is not', () => {
  assert.deepEqual(linkParts('Hotel: https://maps.app/x. Code 4512'), [{ text: 'Hotel: ' }, { text: 'https://maps.app/x', url: 'https://maps.app/x' }, { text: '. Code 4512' }]);
  assert.deepEqual(linkParts('javascript:alert(1) no link'), [{ text: 'javascript:alert(1) no link' }]);
});
