import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameBackFromPicking, cameraPhotoLeft, emptyDraft, parseMomentDraft, writtenAt, type MomentDraft } from '../momentDraft';

const NOW = Date.UTC(2026, 11, 22, 12);
const MIN = 60_000;
const DRAFT: MomentDraft = {
  text: 'Sunrise at the pier',
  mood: '😊',
  photos: [{ uri: 'file:///cache/ImagePicker/a.jpeg', width: 3000, height: 4000, takenAt: null, fromCamera: true }],
  money: { amount: 120, category: 'food' },
  voices: [{ id: 'v1', uri: 'file:///files/voice/v1.m4a' }],
  place: { name: 'Varkala', region: 'Kerala', countryCode: 'IN' },
  usePhotoTime: true,
  chosenWhen: null,
  useNow: false,
  attempt: { entryId: 'e1', expenseId: null },
  picking: null,
  savedAt: NOW,
};

test('a moment being written comes back exactly as it was', () => {
  assert.deepEqual(parseMomentDraft(JSON.stringify(DRAFT)), DRAFT);
});

test('nothing, or something unreadable, is no moment', () => {
  for (const raw of [null, undefined, '', '{', '[]', '"x"', '12', '{}', JSON.stringify({ text: '   ', photos: 'x', voices: [null], savedAt: NOW })]) {
    assert.equal(parseMomentDraft(raw), null, String(raw));
  }
});

test('broken parts are left out, the rest is kept', () => {
  const back = parseMomentDraft(
    JSON.stringify({ text: 'Words', photos: [{ uri: '' }, { width: 3 }, { uri: 'file:///b.jpeg' }], voices: [{ id: 'x' }], money: { amount: '12', category: 'food' }, place: 'Goa', attempt: {}, picking: 'elsewhere' })
  );
  assert.ok(back);
  assert.deepEqual(back.photos.map(p => p.uri), ['file:///b.jpeg']);
  assert.deepEqual([back.text, back.voices, back.money, back.place, back.attempt, back.picking, back.savedAt], ['Words', [], null, null, null, null, 0]);
});

test('an empty box with the camera open is kept: its photo may still come', () => {
  const empty = { ...DRAFT, text: '', photos: [], money: null, voices: [], place: null, picking: 'camera' as const };
  assert.equal(emptyDraft(empty), true);
  assert.equal(parseMomentDraft(JSON.stringify(empty))?.picking, 'camera');
  assert.equal(parseMomentDraft(JSON.stringify({ ...empty, picking: null })), null);
});

test('straight back to the moment only when the camera or picker was open just now', () => {
  assert.equal(cameBackFromPicking({ ...DRAFT, picking: 'camera' }, NOW + 5 * MIN), true);
  assert.equal(cameBackFromPicking({ ...DRAFT, picking: 'library' }, NOW + 5 * MIN), true);
  assert.equal(cameBackFromPicking({ ...DRAFT, picking: 'camera' }, NOW + 45 * MIN), false);
  assert.equal(cameBackFromPicking(DRAFT, NOW + 5 * MIN), false);
});

test('a moment brought back later keeps the time it was written, unless something else says when', () => {
  const later = NOW + 26 * 60 * MIN;
  assert.equal(writtenAt(DRAFT, later), new Date(NOW).toISOString());
  assert.equal(writtenAt(DRAFT, NOW + 10 * MIN), null); // just now
  assert.equal(writtenAt({ ...DRAFT, chosenWhen: '2026-12-20T09:00:00.000Z' }, later), null);
  const taken = { ...DRAFT, photos: [{ uri: 'x', takenAt: '2026-12-21T09:00:00.000Z' }] };
  assert.equal(writtenAt(taken, later), null);
  assert.equal(writtenAt({ ...taken, usePhotoTime: false }, later), new Date(NOW).toISOString());
  assert.equal(writtenAt({ ...DRAFT, savedAt: 0 }, later), null);
});

test('the photo the camera left behind: the newest one written after it opened', () => {
  const at = (name: string, modifiedMs: number, size = 900) => ({ uri: `file:///cache/ImagePicker/${name}`, size, modifiedMs });
  const known = ['file:///data/user/0/app/cache/ImagePicker/in-the-moment.jpeg'];
  const files = [at('last-week.jpeg', NOW - 7 * 24 * 60 * MIN), at('in-the-moment.jpeg', NOW + 9 * MIN), at('taken-now.jpeg', NOW + 2 * MIN), at('closed-without-photo.jpeg', NOW + 3 * MIN, 0)];
  assert.equal(cameraPhotoLeft(files, NOW, known)?.uri, 'file:///cache/ImagePicker/taken-now.jpeg');
  // The camera was closed without a photo, or Android emptied the folder.
  assert.equal(cameraPhotoLeft(files.filter(f => !f.uri.includes('taken-now')), NOW, known), null);
  assert.equal(cameraPhotoLeft([], NOW, []), null);
});
