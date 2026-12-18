import assert from 'node:assert/strict';
import test from 'node:test';
import { iosWidgetProps, iosWidgetTimeline } from '../iosWidgetRules';
import { EMPTY_SNAPSHOT, type WidgetSnapshot } from '../../widgets/widgetView';

const snap: WidgetSnapshot = {
  trips: [{ id: 'spiti', title: 'Spiti Valley', status: 'planned', starts_on: '2026-12-10', ends_on: '2026-12-16', updated_at: null } as never],
  pins: [],
  savedAt: '',
};

test('no journeys: the widget invites you to plan one and opens a new journey', () => {
  const p = iosWidgetProps(EMPTY_SNAPSHOT, new Date('2026-12-07T09:00:00'));
  assert.equal(p.title, 'Plan your next journey');
  assert.equal(p.inline, 'Wayfare · plan a journey');
  assert.equal(p.url, 'wayfare://quick/journey');
});

test('an upcoming journey counts down and opens that journey', () => {
  const p = iosWidgetProps(snap, new Date('2026-12-07T09:00:00'));
  assert.equal(p.label, 'COMING UP');
  assert.equal(p.big, '3');
  assert.equal(p.inline, '3 days to go · Spiti Valley');
  assert.equal(p.url, 'wayfare://quick/trip?trip=spiti');
  assert.equal(p.momentUrl, 'wayfare://quick/moment');
});

test('the timeline moves on at each midnight and skips days that look the same', () => {
  const entries = iosWidgetTimeline(snap, new Date('2026-12-07T09:00:00'), 7);
  assert.equal(entries[0].props.big, '3');
  assert.equal(entries[1].date.getDate(), 8);
  assert.equal(entries[1].props.big, '2');
  const onTheRoad = entries.find(e => e.props.label === 'ON THE ROAD');
  assert.equal(onTheRoad?.props.big, 'Day 1');
  assert.equal(onTheRoad?.date.getHours(), 0);
  assert.equal(iosWidgetTimeline(EMPTY_SNAPSHOT, new Date('2026-12-07T09:00:00')).length, 1);
});
