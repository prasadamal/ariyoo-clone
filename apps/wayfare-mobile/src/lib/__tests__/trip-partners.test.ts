import assert from 'node:assert/strict';
import test from 'node:test';
import { facesFor, initialsFor, nameParts, PARTNER_TONES, PARTNER_TONES_DARK, tonesFor } from '../partnerFaces';
import { partnerNewsLine, partnerNewsWhen, partnerRefusalLine, partnerStatusLine, partnerTripRow, type PartnerStatus } from '../tripPartnersRules';

const p = (user_id: string, display_name: string | null, username: string | null = null, role = 'partner') => ({ user_id, display_name, username, role });

test('initials: one letter when nobody shares it', () => {
  assert.deepEqual(initialsFor([p('a', 'Amal Prasad'), p('r', 'Riya Menon'), p('pr', 'Prasad')]), { a: 'A', r: 'R', pr: 'P' });
});

test('initials: two letters of the first name when two share a letter', () => {
  assert.deepEqual(initialsFor([p('a', 'Amal Prasad'), p('n', 'Anu Joseph'), p('r', 'Riya')]), { a: 'AM', n: 'AN', r: 'R' });
});

test('initials: first and last when two have the same first name, then a number', () => {
  assert.deepEqual(initialsFor([p('a', 'Amal Prasad'), p('b', 'Amal Menon')]), { a: 'AP', b: 'AM' });
  assert.deepEqual(initialsFor([p('a', 'Amal P'), p('b', 'Amal P')]), { a: 'AP1', b: 'AP2' });
});

test('initials: a username stands in for a missing name, and other scripts work', () => {
  assert.deepEqual(nameParts({ display_name: null, username: 'riya.menon' }), { first: 'riya', last: 'menon' });
  assert.deepEqual(initialsFor([p('x', null, 'kiran_r'), p('m', 'മനു')]), { x: 'K', m: 'മ' });
  assert.deepEqual(initialsFor([p('e', '  ')]), { e: '?' });
});

test('colours: the owner is always Wayfare purple, and nobody shares a colour', () => {
  const people = [p('owner', 'Amal', null, 'owner'), ...Array.from({ length: 10 }, (_, i) => p(`u${i}`, `P${i}`))];
  const tones = tonesFor(people);
  assert.equal(tones.owner, 0);
  assert.equal(new Set(Object.values(tones)).size, 11, 'eleven people, eleven colours');
  for (const id of Object.keys(tones)) if (id !== 'owner') assert.ok(tones[id] >= 1 && tones[id] < PARTNER_TONES.length);
});

test('colours: a person keeps theirs when someone else joins later', () => {
  const before = tonesFor([p('o', 'O', null, 'owner'), p('riya', 'Riya')]);
  const after = tonesFor([p('o', 'O', null, 'owner'), p('riya', 'Riya'), p('anu', 'Anu')]);
  assert.equal(after.riya, before.riya);
  assert.equal(PARTNER_TONES.length, PARTNER_TONES_DARK.length);
});

test('faces carry initials, colour and a name for the badge', () => {
  const faces = facesFor([p('o', 'Amal Prasad', 'amal', 'owner'), p('n', 'Anu Joseph', 'anu.j')]);
  assert.deepEqual(faces.o, { initials: 'AM', tone: 0, name: 'Amal Prasad', username: 'amal' });
  assert.equal(faces.n.initials, 'AN');
  assert.equal(facesFor([p('z', null, 'zed')]).z.name, '@zed');
});

test('every answer from the server has its own plain line', () => {
  const all: PartnerStatus[] = ['ok', 'none', 'self', 'already', 'invited', 'later', 'full', 'busy', 'private', 'not_owner'];
  const lines = all.map(s => partnerStatusLine(s, 'riya.menon', 'Riya Menon'));
  assert.equal(new Set(lines).size, all.length);
  assert.match(partnerStatusLine('none', 'riya.menn'), /No traveller called @riya\.menn/);
  assert.match(partnerStatusLine('ok', 'riya', null), /@riya accepts/);
});

test('a refusal says what to know, never the database\u2019s words', () => {
  assert.equal(partnerRefusalLine('Goa', 'new row violates row-level security policy for table "entries"'), 'Adding to Goa is closed. What you wrote is safe here.');
  assert.equal(partnerRefusalLine('Goa', 'A moment can have up to 10 photos.'), 'Goa: A moment can have up to 10 photos.');
  assert.equal(partnerRefusalLine('Goa', 'duplicate key value violates unique constraint'), null);
});

test('a partner trip never carries notes, budget or a link', () => {
  const row = partnerTripRow({ trip_id: 't', title: 'Goa', trip_type: 'beach', destination: 'Goa', starts_on: '2026-12-28', ends_on: null, status: 'active', created_at: 'c', updated_at: 'u', owner_id: 'o' });
  assert.equal(row.id, 't');
  assert.equal(row.user_id, 'o');
  assert.equal(row.notes, null);
  assert.equal(row.budget_total, null);
  assert.equal(row.share_id, null);
  assert.equal(row.visibility, 'private');
});

// The owner's "added moments" line: true day words, one count per moment, and closed stays closed.
const now = new Date(2026, 11, 31, 7, 3);
const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString();
const m = (id: string, author: string | null, updated: string) => ({ id, author_id: author, updated_at: updated });

test('partner news: says yesterday for moments added yesterday, not today', () => {
  const line = partnerNewsLine([m('1', 'k', at(30, 18)), m('2', 'k', at(30, 20))], ['k'], { k: 'komal' }, new Set(), now);
  assert.equal(line?.text, 'komal added 2 moments yesterday');
  assert.deepEqual(line?.ids, ['1', '2']);
});

test('partner news: today, a date, and no day word when they span days', () => {
  assert.equal(partnerNewsLine([m('1', 'k', at(31, 6))], ['k'], { k: 'Komal R' }, new Set(), now)?.text, 'Komal added 1 moment today');
  assert.equal(partnerNewsLine([m('1', 'k', at(28, 9))], ['k'], { k: 'Komal' }, new Set(), now)?.text, 'Komal added 1 moment on Mon 28 Dec');
  assert.equal(partnerNewsLine([m('1', 'k', at(29, 9)), m('2', 'k', at(31, 6))], ['k'], { k: 'Komal' }, new Set(), now)?.text, 'Komal added 2 moments this week');
});

test('partner news: closed moments stay closed; a newer one brings the line back with only it', () => {
  const seen = new Set(['1', '2']);
  assert.equal(partnerNewsLine([m('1', 'k', at(30, 18)), m('2', 'k', at(31, 6))], ['k'], { k: 'Komal' }, seen, now), null);
  const back = partnerNewsLine([m('1', 'k', at(30, 18)), m('2', 'k', at(31, 6)), m('3', 'k', at(31, 7))], ['k'], { k: 'Komal' }, seen, now);
  assert.equal(back?.text, 'Komal added 1 moment today');
  assert.deepEqual(back?.ids, ['3']);
});

test('partner news: an edit or a second copy of the same moment counts once; own and old moments never count', () => {
  const line = partnerNewsLine(
    [m('1', 'k', at(31, 6)), m('1', 'k', at(31, 7)), m('me', null, at(31, 6)), m('old', 'k', at(20, 6)), m('x', 'stranger', at(31, 6))],
    ['k'], { k: 'Komal' }, new Set(), now);
  assert.equal(line?.text, 'Komal added 1 moment today');
});

test('partner news: two and three partners read naturally', () => {
  const two = partnerNewsLine([m('1', 'k', at(31, 6)), m('2', 'r', at(31, 6))], ['k', 'r'], { k: 'Komal', r: 'Riya' }, new Set(), now);
  assert.equal(two?.text, 'Komal and Riya added 2 moments today');
  const three = partnerNewsLine([m('1', 'k', at(31, 6)), m('2', 'r', at(31, 6)), m('3', 'j', at(31, 6))], ['k', 'r', 'j'], { k: 'Komal', r: 'Riya' }, new Set(), now);
  assert.equal(three?.text, 'Komal and 2 others added 3 moments today');
});

test('partner news day words follow the phone calendar', () => {
  assert.equal(partnerNewsWhen(new Date(2026, 11, 31, 0, 5), now), 'today');
  assert.equal(partnerNewsWhen(new Date(2026, 11, 30, 23, 55), now), 'yesterday');
  assert.equal(partnerNewsWhen(new Date(2027, 0, 1, 1), new Date(2027, 0, 1, 9)), 'today');
});
