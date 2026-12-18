import assert from 'node:assert/strict';
import test from 'node:test';
import { PIN_SLACK_MS, isVerifiedPlace, pinFitsMoment, trustedFix } from '../fixTrust';

const now = 1_800_000_000_000;

test('a fresh, accurate reading from the phone verifies the place', () => {
  assert.equal(trustedFix({ mocked: false, accuracy: 12, timestamp: now - 5_000 }, now), true);
  assert.equal(trustedFix({ accuracy: 150, timestamp: now }, now), true, 'mocked unknown (iOS) is fine');
});

test('fake-GPS apps, old readings and rough fixes do not', () => {
  assert.equal(trustedFix({ mocked: true, accuracy: 5, timestamp: now }, now), false, 'fake GPS');
  assert.equal(trustedFix({ accuracy: 900, timestamp: now }, now), false, 'too rough');
  assert.equal(trustedFix({ accuracy: null, timestamp: now }, now), false, 'no accuracy');
  assert.equal(trustedFix({ accuracy: 10, timestamp: now - 10 * 60_000 }, now), false, 'ten minutes old');
  assert.equal(trustedFix({ accuracy: 10, timestamp: now + 5 * 60_000 }, now), false, 'from the future');
});

test('a moment is verified when it kept its point', () => {
  assert.equal(isVerifiedPlace({ latitude: 9.96, longitude: 76.24 }), true);
  assert.equal(isVerifiedPlace({ latitude: null, longitude: null }), false);
  assert.equal(isVerifiedPlace({}), false);
});

test('the pin vouches only for a moment set near the time of the reading', () => {
  const fixedAt = Date.parse('2026-03-10T09:00:00Z');
  assert.equal(pinFitsMoment(fixedAt, '2026-03-10T09:00:00Z'), true, 'now');
  assert.equal(pinFitsMoment(fixedAt, new Date(fixedAt + PIN_SLACK_MS).toISOString()), true, 'within the half hour');
  assert.equal(pinFitsMoment(fixedAt, '2026-03-08T18:00:00Z'), false, 'a moment back-dated two days');
  assert.equal(pinFitsMoment(fixedAt, new Date(fixedAt + PIN_SLACK_MS + 60_000).toISOString()), false);
  assert.equal(pinFitsMoment(null, '2026-03-10T09:00:00Z'), false, 'no reading');
  assert.equal(pinFitsMoment(fixedAt, 'not a date'), false);
});
