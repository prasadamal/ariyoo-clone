import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoPinApplies, momentHasContent } from '../autoPinRules';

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
