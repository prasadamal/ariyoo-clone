import assert from 'node:assert/strict';
import test from 'node:test';
import { appShortcuts, QUICK_ACTIONS, quickTarget } from '../quickActions';

const today = new Date('2026-11-28T10:00:00');
const t = (id: string, starts_on: string | null, ends_on: string | null, status = 'active') => ({ id, title: id, status, starts_on, ends_on, updated_at: '2026-11-01' });

test('shortcuts land in the journey you are on', () => {
  const trips = [t('now', '2026-11-27', '2026-11-30'), t('soon', '2026-12-05', '2026-12-06'), t('done', '2026-10-01', '2026-10-02')];
  const o = { today, canStartJourney: true };
  assert.equal(quickTarget('moment', trips, o), '/trip/now?start=compose');
  assert.equal(quickTarget('record', trips, o), '/trip/now?start=record');
  assert.equal(quickTarget('moments', trips, o), '/trip/now');
  assert.equal(quickTarget('notes', trips, o), '/trip/now?tab=pack');
  assert.equal(quickTarget('trip', trips, { ...o, tripId: 'done' }), '/trip/done');
  assert.equal(quickTarget('trip', trips, { ...o, tripId: 'gone' }), '/(tabs)');
});

test('with no journey on the road, a moment goes to the diary; guests sign up to start a journey', () => {
  const trips = [t('soon', '2026-12-05', '2026-12-06')];
  assert.equal(quickTarget('moment', trips, { today, canStartJourney: false }), '/(tabs)/journal');
  assert.equal(quickTarget('record', trips, { today, canStartJourney: false }), '/(tabs)');
  assert.equal(quickTarget('notes', trips, { today, canStartJourney: false }), '/trip/soon?tab=pack');
  assert.equal(quickTarget('journey', [], { today, canStartJourney: false }), '/register?reason=journey');
  assert.equal(quickTarget('journey', [], { today, canStartJourney: true }), '/trip/new');
  assert.equal(quickTarget('nonsense', [], { today, canStartJourney: true }), '/(tabs)');
});

test('app-icon shortcuts: the same four on Android and iPhone, with each platform’s icons; none on web', () => {
  const android = appShortcuts('android', false);
  const ios = appShortcuts('ios', false);
  assert.deepEqual(android.map(a => a.params.href), ios.map(a => a.params.href));
  assert.deepEqual(android.map(a => a.icon), ['shortcut_moment', 'shortcut_journey', 'shortcut_record', 'shortcut_notes']);
  assert.ok(ios.every(a => a.icon.startsWith('symbol:')));
  assert.equal(ios[3].title, 'Packing list');
  assert.equal(appShortcuts('ios', true)[3].title, 'Trip notes');
  assert.deepEqual(appShortcuts('web', false), []);
  for (const a of ios) assert.ok(QUICK_ACTIONS.includes(a.params.href.replace('/quick/', '') as never));
});
