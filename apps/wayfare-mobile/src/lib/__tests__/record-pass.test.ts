import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quickTarget } from '../quickActions';
import { leaveRecordPass, takeRecordPass } from '../recordPass';

const now = new Date(2026, 11, 26);
const trip = { id: 'goa', starts_on: '2026-12-24', ends_on: '2026-12-28', status: 'active' } as Parameters<typeof quickTarget>[1][number];

test('a link cannot start the microphone; the shortcut can, once and only in that journey', () => {
  assert.equal(takeRecordPass('goa'), false, 'opened by a link: no pass');
  const target = quickTarget('record', [trip], { today: now, canStartJourney: true, startMic: true });
  leaveRecordPass(target);
  assert.equal(takeRecordPass('goa'), true);
  assert.equal(takeRecordPass('goa'), false, 'used');
  leaveRecordPass(target);
  assert.equal(takeRecordPass('another'), false);
  assert.equal(takeRecordPass('goa'), false, 'and it does not wait for a later link');
});

test('other shortcuts leave no pass', () => {
  leaveRecordPass(quickTarget('record', [trip], { today: now, canStartJourney: true, startMic: true }));
  leaveRecordPass(quickTarget('moment', [trip], { today: now, canStartJourney: true }));
  assert.equal(takeRecordPass('goa'), false);
});
