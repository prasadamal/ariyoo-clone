import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addSharedNote, changeNote, isPlaceNote, MAX_NOTES_TEXT, NOTE_KINDS, noteIcon, noteKind, notesFit, parseNotes as parseStored, serializeNotes, type TripNote } from '../tripNotes';

/** Notes as read, without the stored text each keeps (checked on its own below). */
const parseNotes = (raw: string | null | undefined): TripNote[] => parseStored(raw).map(({ raw: _raw, ...n }) => n);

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

test('every kind shows as chosen once it is picked, "Other" too', () => {
  for (const k of NOTE_KINDS.filter(kind => kind !== 'Other')) assert.equal(noteKind(k, false), k);
  assert.equal(noteKind('', true), 'Other'); // tapped: it has no title of its own
  assert.equal(noteKind('Parking', false), 'Other'); // a title you typed yourself
  assert.equal(noteKind('address ', true), 'Address'); // typed by hand, or picked after "Other"
  assert.equal(noteKind('  ', false), null); // a new note: nothing picked yet
});

test('a title line with the text on the next lines keeps it', () => {
  assert.deepEqual(parseNotes('Address:\nCasa Azul\nGoa'), [{ title: 'Address', text: 'Casa Azul\nGoa' }]);
});

test('a time in a note without a title is not cut in two', () => {
  for (const words of ['Check-in 2:00 pm, ring the bell', 'Last bus back from the fort leaves at 5:40 pm', '14:30 ferry to the island']) {
    assert.deepEqual(parseNotes(words), [{ title: null, text: words }]);
    // Changed and saved, it is still what was typed (it became "2: 00 pm").
    const [note] = parseStored(words);
    assert.equal(serializeNotes([{ title: note.title, text: note.text }]), words);
  }
  // A title before a time stays a title.
  assert.deepEqual(parseNotes('Check-in: 2:00 pm'), [{ title: 'Check-in', text: '2:00 pm' }]);
  assert.deepEqual(parseNotes('Day 2: 09:30 bus'), [{ title: 'Day 2', text: '09:30 bus' }]);
  assert.deepEqual(parseNotes('Wifi:goa123'), [{ title: 'Wifi', text: 'goa123' }]);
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

test('editing one note leaves the others exactly as they were stored', () => {
  const stored = 'Wifi:goa123\n\nhttps://booking.example/abc\n\nCheck: in after 2';
  const notes = parseStored(stored);
  const next = changeNote(notes, notes[1], { title: 'Booking', text: 'https://booking.example/abc' });
  assert.equal(serializeNotes(next!), 'Wifi:goa123\n\nBooking: https://booking.example/abc\n\nCheck: in after 2');
  // Unchanged notes round-trip byte for byte.
  assert.equal(serializeNotes(notes), stored);
});

test('a note changed or deleted meanwhile is not overwritten', () => {
  const before = parseStored('A: one\n\nB: two');
  const now = parseStored('A: one, changed on the other phone\n\nB: two');
  assert.equal(changeNote(now, before[0], { title: 'A', text: 'mine' }), null);
  assert.deepEqual(changeNote(now, before[1], null)!.map(n => n.text), ['one, changed on the other phone']);
  // A note added meanwhile stays when another note is edited.
  const grown = parseStored('A: one\n\nC: new\n\nB: two');
  assert.deepEqual(changeNote(grown, before[1], { title: 'B', text: 'three' })!.map(n => n.text), ['one', 'new', 'three']);
});

test('shared-in words become one note, and a full journey refuses instead of cutting them off', () => {
  assert.equal(addSharedNote(null, ' Door code 4512 '), 'Door code 4512');
  assert.equal(addSharedNote('Wifi: goa123\n', 'Line one\n\nLine two'), 'Wifi: goa123\n\nLine one\nLine two');
  assert.equal(parseNotes(addSharedNote('Wifi: goa123', 'Line one\n\nLine two')).length, 2);
  assert.throws(() => addSharedNote('x'.repeat(MAX_NOTES_TEXT - 3), 'too long'), /full/);
  assert.throws(() => addSharedNote('Wifi: goa123', '   '), /no words/);
});
