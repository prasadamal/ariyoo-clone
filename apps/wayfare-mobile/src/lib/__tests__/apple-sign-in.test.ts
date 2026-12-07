import assert from 'node:assert/strict';
import test from 'node:test';
import { appleDisplayName, appleErrorKind, isNewAccount, showAppleButton } from '../appleSignInRules';

test('Continue with Apple shows on iPhone only, when the phone supports it', () => {
  assert.equal(showAppleButton('ios', true), true);
  assert.equal(showAppleButton('ios', false), false);
  assert.equal(showAppleButton('android', true), false);
  assert.equal(showAppleButton('web', true), false);
});

test("Apple's shared name becomes the display name; empty or missing gives none", () => {
  assert.equal(appleDisplayName({ givenName: ' Meera ', familyName: 'Nair' }), 'Meera Nair');
  assert.equal(appleDisplayName({ givenName: 'Arif', familyName: null }), 'Arif');
  assert.equal(appleDisplayName({ givenName: '', familyName: ' ' }), null);
  assert.equal(appleDisplayName({ givenName: 'A' }), null);
  assert.equal(appleDisplayName(null), null);
  assert.equal(appleDisplayName({ givenName: 'x'.repeat(80) })!.length, 60);
});

test("only an account made just now takes Apple's name", () => {
  const now = Date.parse('2026-12-07T10:00:00Z');
  assert.equal(isNewAccount('2026-12-07T09:59:30Z', now), true);
  assert.equal(isNewAccount('2026-11-01T09:00:00Z', now), false);
  assert.equal(isNewAccount(undefined, now), false);
  assert.equal(isNewAccount('not a date', now), false);
});

test("closing Apple's sheet is a cancel, anything else an error", () => {
  assert.equal(appleErrorKind({ code: 'ERR_REQUEST_CANCELED' }), 'cancelled');
  assert.equal(appleErrorKind({ code: 'ERR_REQUEST_FAILED' }), 'error');
  assert.equal(appleErrorKind(new Error('x')), 'error');
  assert.equal(appleErrorKind(null), 'error');
});
