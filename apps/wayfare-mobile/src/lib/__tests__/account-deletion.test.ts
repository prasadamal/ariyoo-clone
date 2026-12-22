import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deleteAccountAlert } from '../accountDeletion';

test('a failure before the cloud account is gone says it was not deleted', () => {
  const [title, body] = deleteAccountAlert('cloud', 'Check your connection.');
  assert.equal(title, 'Account not deleted yet');
  assert.equal(body, 'Check your connection.');
});

test('a phone cleanup problem after deletion never says "not deleted"', () => {
  const [title, body] = deleteAccountAlert('phone');
  assert.equal(title, 'Account deleted');
  assert.match(body, /permanently deleted/);
  assert.match(body, /still on this phone/);
  assert.doesNotMatch(`${title} ${body}`, /not deleted/i);
});

test('a clean deletion says so', () => {
  const [title, body] = deleteAccountAlert('done');
  assert.equal(title, 'Account deleted');
  assert.doesNotMatch(body, /still on this phone/);
});
