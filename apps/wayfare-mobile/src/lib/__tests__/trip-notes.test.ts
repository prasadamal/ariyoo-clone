import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPlaceNote, MAX_NOTES_TEXT, noteIcon, notesFit, parseNotes, serializeNotes } from '../tripNotes';

test('notes round-trip through the journey text', () => {
  const notes = [
    { title: 'Wi-Fi password', text: 'SeaBreeze_5G · goa2026!' },
    { title: 'Hotel address', text: 'Casa Azul, H.No 42\nCalangute Beach Road, Goa' },
    { title: null, text: 'Bring the charger for the scooter' },
  ];
  const raw = serializeNotes(notes);
  assert.equal(raw, 'Wi-Fi password: SeaBreeze_5G · goa2026!\n\nHotel address: Casa Azul, H.No 42\nCalangute Beach Road, Goa\n\nBring the charger for the scooter');
  assert.deepEqual(parseNotes(raw), notes);
});

test('notes saved before (free text, shared links) stay, as notes without a title', () => {
  assert.deepEqual(parseNotes('Door code 4471'), [{ title: null, text: 'Door code 4471' }]);
  assert.deepEqual(parseNotes('https://booking.example/abc'), [{ title: null, text: 'https://booking.example/abc' }]);
  assert.deepEqual(parseNotes(null), []);
  assert.deepEqual(parseNotes('  \n\n '), []);
  // Windows line ends and several empty lines between notes.
  assert.deepEqual(parseNotes('A: one\r\n\r\n\r\nB: two'), [{ title: 'A', text: 'one' }, { title: 'B', text: 'two' }]);
});

test('a title line with the text on the next lines keeps it', () => {
  assert.deepEqual(parseNotes('Address:\nCasa Azul\nGoa'), [{ title: 'Address', text: 'Casa Azul\nGoa' }]);
});

test("an empty line inside a note can't split it, and a colon in the title can't change it", () => {
  const raw = serializeNotes([{ title: 'Check: in', text: 'After 2 pm\n\nRef AZ4471' }]);
  assert.deepEqual(parseNotes(raw), [{ title: 'Check  in', text: 'After 2 pm\nRef AZ4471' }]);
});

test('empty notes are dropped; no notes means no text', () => {
  assert.equal(serializeNotes([]), null);
  assert.equal(serializeNotes([{ title: 'Wi-Fi', text: '   ' }]), null);
});

test('the total limit', () => {
  assert.equal(notesFit([{ title: null, text: 'x'.repeat(MAX_NOTES_TEXT) }]), true);
  assert.equal(notesFit([{ title: 'A', text: 'x'.repeat(MAX_NOTES_TEXT) }]), false);
});

test('icons and Open in Maps follow the title', () => {
  assert.equal(noteIcon('Wi-Fi password'), 'wifi');
  assert.equal(noteIcon('Hotel address'), 'map-marker-outline');
  assert.equal(noteIcon('Check-in'), 'clipboard-text-outline');
  assert.equal(noteIcon('Phone'), 'phone-outline');
  assert.equal(noteIcon(null), 'note-text-outline');
  assert.equal(isPlaceNote('Address'), true);
  assert.equal(isPlaceNote('Wi-Fi'), false);
});
