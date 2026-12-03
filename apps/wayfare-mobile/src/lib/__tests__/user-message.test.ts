import assert from 'node:assert/strict';
import test from 'node:test';
import { userMessage } from '../userMessage';

test('no browser on the phone: a plain explanation, never the native error', () => {
  const e = new Error("Call to function 'ExpoWebBrowser.openBrowserAsync' has been rejected.\n→ Caused by: No matching browser activity found");
  const m = userMessage(e, 'Google sign-in did not finish.');
  assert.match(m, /web browser/);
  assert.doesNotMatch(m, /ExpoWebBrowser|Caused by/);
});

test('network failures say to check the connection', () => {
  assert.match(userMessage(new TypeError('Network request failed'), 'x'), /internet connection/);
  assert.match(userMessage(new Error('Failed to fetch'), 'x'), /internet connection/);
  assert.match(userMessage(new Error('FetchError: The user aborted a request.'), 'x'), /internet connection/);
});

test('other technical messages give way to the fallback', () => {
  assert.equal(userMessage(new Error('new row violates row-level security policy for table "trips"'), 'Could not save'), 'Could not save');
  assert.equal(userMessage(new TypeError("Cannot read properties of undefined (reading 'id')"), 'Could not save'), 'Could not save');
  assert.equal(userMessage(new Error("Call to function 'ExpoLocation.getCurrentPositionAsync' has been rejected."), 'Could not get location'), 'Could not get location');
  assert.equal(userMessage(new Error('x'.repeat(300)), 'Could not save'), 'Could not save');
});

test("the app's own plain messages pass through; empty and odd values use the fallback", () => {
  assert.equal(userMessage(new Error('That username is taken.'), 'x'), 'That username is taken.');
  assert.equal(userMessage(new Error(''), 'Could not save'), 'Could not save');
  assert.equal(userMessage(undefined, 'Could not save'), 'Could not save');
  assert.equal(userMessage({ message: 'Email rate limit exceeded' }, 'x'), 'Too many tries in a short time. Wait a minute, then try again.');
  assert.match(userMessage(new Error('Invalid login credentials'), 'x'), /don't match/);
});
