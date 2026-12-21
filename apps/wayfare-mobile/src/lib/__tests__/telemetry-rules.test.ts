import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consentFromStored, crashReportsOn, enqueue, sendable, isRateLimited, MAX_QUEUE, scrubDetail, shouldCount, type QueuedEvent } from '../telemetryRules';

test('error text leaves no personal details', () => {
  const s = scrubDetail('Failed for amal@example.com at file:///data/user/0/x/photo.jpg id 9876543210 https://x.co/a?token=abc eyJhbGc.eyJzdWIi.sig')!;
  assert.doesNotMatch(s, /amal@|9876543210|token=abc|\/data\/user|eyJhbGc/);
  assert.match(s, /<email>/);
  assert.equal(scrubDetail(null), null);
  assert.equal(scrubDetail('x'.repeat(3000))!.length, 1501);
});

test('the waiting list is capped, oldest dropped first', () => {
  let q: QueuedEvent[] = [];
  for (let i = 0; i < MAX_QUEUE + 5; i++) q = enqueue(q, { kind: 'event', name: `e${i}`, detail: null, at: '' });
  assert.equal(q.length, MAX_QUEUE);
  assert.equal(q[0].name, 'e5');
});

test('app_open counts once a day', () => {
  assert.equal(shouldCount('app_open', '2026-11-24', '2026-11-24'), false);
  assert.equal(shouldCount('app_open', '2026-11-23', '2026-11-24'), true);
  assert.equal(shouldCount('moment_added', '2026-11-24', '2026-11-24'), true);
});

test('usage reports wait for a yes: no answer counts as off', () => {
  assert.equal(consentFromStored('on'), 'on');
  assert.equal(consentFromStored('off'), 'off');
  assert.equal(consentFromStored(null), null);
  assert.equal(consentFromStored(undefined), null);
  assert.equal(consentFromStored('yes'), null);
});

test('a refusal for sending too much is recognised', () => {
  assert.equal(isRateLimited('rate limit: too many event rows from this install, try again later'), true);
  assert.equal(isRateLimited('Rate limit: the daily feedback limit is reached'), true);
  assert.equal(isRateLimited('permission denied for table app_events'), false);
  assert.equal(isRateLimited(null), false);
});

test('crash reports are on unless turned off; an old "No thanks" keeps them off', () => {
  assert.equal(crashReportsOn(null, null), true);
  assert.equal(crashReportsOn(null, 'on'), true);
  assert.equal(crashReportsOn(null, 'off'), false);
  assert.equal(crashReportsOn('on', 'off'), true);
  assert.equal(crashReportsOn('off', 'on'), false);
});

test('only allowed kinds are sent', () => {
  const q: QueuedEvent[] = [{ kind: 'event', name: 'a', detail: null, at: '' }, { kind: 'error', name: 'b', detail: null, at: '' }];
  assert.deepEqual(sendable(q, false, true).map(x => x.name), ['b']);
  assert.deepEqual(sendable(q, true, false).map(x => x.name), ['a']);
  assert.equal(sendable(q, false, false).length, 0);
});
