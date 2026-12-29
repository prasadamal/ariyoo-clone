import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSnapshot, tripWidgetView, widgetLink } from '../../widgets/widgetView';

const today = new Date('2026-11-28T10:00:00');
const t = (id: string, starts_on: string | null, ends_on: string | null) => ({ id, title: id.toUpperCase(), status: 'active', starts_on, ends_on });

test('the trip widget shows the journey you are on, or the countdown to the next', () => {
  const snap = { trips: [t('goa', '2026-11-27', '2026-11-30'), t('ladakh', '2026-12-10', '2026-12-15')], pins: [], savedAt: '' };
  assert.deepEqual(tripWidgetView(snap, null, today), { tripId: 'goa', title: 'GOA', label: 'ON THE ROAD', big: 'Day 2', caption: 'of 4' });
  assert.deepEqual(tripWidgetView({ ...snap, trips: [snap.trips[1]] }, null, today), { tripId: 'ladakh', title: 'LADAKH', label: 'COMING UP', big: '12', caption: 'days to go' });
  assert.equal(tripWidgetView(snap, 'ladakh', today).tripId, 'ladakh');
  assert.equal(tripWidgetView(snap, 'deleted', today).tripId, 'goa');
  assert.equal(tripWidgetView({ trips: [], pins: [], savedAt: '' }, null, today).tripId, null);
});

test('widget links and broken snapshots', () => {
  assert.equal(widgetLink('moment'), 'wayfare://quick/moment');
  assert.equal(widgetLink('trip', { tripId: 'a b' }), 'wayfare://quick/trip?trip=a%20b');
  assert.equal(widgetLink('record', { mark: '1a2b3c4d' }), 'wayfare://quick/record?k=1a2b3c4d');
  assert.equal(widgetLink('trip', { tripId: 'goa', mark: '1a2b3c4d' }), 'wayfare://quick/trip?trip=goa&k=1a2b3c4d');
  assert.deepEqual(parseSnapshot('nope').trips, []);
  assert.deepEqual(parseSnapshot(JSON.stringify({ trips: [{ id: 1 }, { id: 'x', title: 'X' }] })).trips.map(x => x.id), ['x']);
});
