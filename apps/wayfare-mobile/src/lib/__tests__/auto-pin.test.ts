import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoPinApplies, autoPlaceFits, momentHasContent, wordsLeft } from '../autoPinRules';

const TODAY = new Date(2026, 11, 30, 10, 0); // Wed 30 Dec 2026 on the phone's clock
const base = { on: true, everyday: false, canEdit: true, status: 'active', startsOn: '2026-12-29', endsOn: '2026-12-31', today: TODAY };

test('a journey of your own that is on today pins moments by itself', () => {
  assert.equal(autoPinApplies(base), true);
  assert.equal(autoPinApplies({ ...base, endsOn: null }), true, 'open-ended journey on the road');
  assert.equal(autoPinApplies({ ...base, startsOn: '2026-12-30', endsOn: '2026-12-30' }), true, 'a day trip today');
});

test('the setting turns it off', () => {
  assert.equal(autoPinApplies({ ...base, on: false }), false);
});

test('planned, finished, undated and completed journeys keep the pin as a tap', () => {
  assert.equal(autoPinApplies({ ...base, startsOn: '2027-01-05', endsOn: '2027-01-08' }), false, 'not started');
  assert.equal(autoPinApplies({ ...base, startsOn: '2026-12-01', endsOn: '2026-12-03' }), false, 'dates over');
  assert.equal(autoPinApplies({ ...base, startsOn: null, endsOn: null }), false, 'no dates');
  assert.equal(autoPinApplies({ ...base, status: 'completed' }), false, 'marked complete');
});

test('the everyday journal and other people\u2019s journeys keep the pin as a tap', () => {
  assert.equal(autoPinApplies({ ...base, everyday: true }), false);
  assert.equal(autoPinApplies({ ...base, canEdit: false }), false, 'Trip Partner or crew member');
});

test('an empty moment box gets no reading', () => {
  assert.equal(momentHasContent({ text: '  ', photos: 0, voices: 0, money: false }), false);
  assert.equal(momentHasContent({ text: 'Tea', photos: 0, voices: 0, money: false }), true);
  assert.equal(momentHasContent({ text: '', photos: 1, voices: 0, money: false }), true);
  assert.equal(momentHasContent({ text: '', photos: 0, voices: 1, money: false }), true);
  assert.equal(momentHasContent({ text: '', photos: 0, voices: 0, money: true }), true);
});

test('a place read now belongs only to a moment of now', () => {
  const now = Date.UTC(2026, 11, 30, 4, 30);
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  assert.equal(autoPlaceFits(now - 60_000, null, now), true, 'written now');
  assert.equal(autoPlaceFits(now, at(-10), now), true, 'a photo taken ten minutes ago');
  assert.equal(autoPlaceFits(now, at(-4 * 24 * 60), now), false, 'put on an earlier day of the journey');
  assert.equal(autoPlaceFits(now, at(-6 * 60), now), false, 'this morning\u2019s photo, added at the hotel');
  assert.equal(autoPlaceFits(now - 45 * 60_000, null, now), false, 'read long ago, and written on since: maybe somewhere else by now');
  assert.equal(autoPlaceFits(now, 'not a time', now), false);
});

test('words typed while a moment is being saved stay in the box', () => {
  assert.equal(wordsLeft('Tea at the pass.', 'Tea at the pass.'), '');
  assert.equal(wordsLeft('Tea at the pass. Then snow', 'Tea at the pass.'), 'Then snow');
  assert.equal(wordsLeft('A new one', 'Tea at the pass.'), 'A new one');
  assert.equal(wordsLeft('', 'Tea at the pass.'), '', 'emptied meanwhile');
  assert.equal(wordsLeft('A caption', ''), 'A caption', 'a photo was saved without words');
});
