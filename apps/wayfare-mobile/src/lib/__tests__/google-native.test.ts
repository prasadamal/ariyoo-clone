import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterSheet, afterSupabase, googleRoute, isWebClientId, REPEAT_CANCEL_MS, repeatCancelGoesToBrowser } from '../googleNativeRules';

const ID = '123456789012-abcdef0123456789abcdef0123456789.apps.googleusercontent.com';

test('Google\'s sheet is used only on Android, with the module in the build and a web client ID', () => {
  assert.equal(googleRoute({ os: 'android', webClientId: ID, hasNativeModule: true }), 'native');
  assert.equal(googleRoute({ os: 'android', webClientId: undefined, hasNativeModule: true }), 'browser');
  assert.equal(googleRoute({ os: 'android', webClientId: ID, hasNativeModule: false }), 'browser');
  assert.equal(googleRoute({ os: 'ios', webClientId: ID, hasNativeModule: true }), 'browser');
  assert.equal(googleRoute({ os: 'web', webClientId: ID, hasNativeModule: false }), 'browser');
  assert.equal(googleRoute({ os: 'android', webClientId: 'app.ariyoo.wayfare', hasNativeModule: true }), 'browser');
});

test('only a web client ID counts', () => {
  assert.ok(isWebClientId(ID));
  assert.ok(!isWebClientId(undefined));
  assert.ok(!isWebClientId(''));
  assert.ok(!isWebClientId(`${ID} `));
  assert.ok(!isWebClientId('GOCSPX-secret'));
});

test('the sheet\'s answer: token, cancelled, or the browser with the reason logged', () => {
  assert.deepEqual(afterSheet({ status: 'signed-in', idToken: 'jwt', rawNonce: 'n' }), { kind: 'token', idToken: 'jwt', rawNonce: 'n' });
  // Closing Google's sheet means "not now": no browser opens behind it.
  assert.deepEqual(afterSheet({ status: 'cancelled' }), { kind: 'cancelled' });
  assert.deepEqual(afterSheet({ status: 'cancelled', message: 'activity is cancelled by the user.' }), { kind: 'cancelled' });
  // Google refusing (signing key not registered) also arrives as a cancel: the browser, reason logged.
  const reauth = afterSheet({ status: 'cancelled', message: '[16] Account reauth failed.' });
  assert.equal(reauth.kind, 'browser');
  assert.match((reauth as { report: string }).report, /\[16\]/);
  assert.equal(afterSheet({ status: 'cancelled', message: 'Caller has been temporarily blocked due to too many canceled sign-in prompts.' }).kind, 'browser');
  // A setup problem (signing key not registered with Google): still get in, through the browser.
  const dev = afterSheet({ status: 'failed', code: 'android.credentials.GetCredentialException.TYPE_UNKNOWN', message: '[28444] Developer console is not set up correctly.' });
  assert.equal(dev.kind, 'browser');
  assert.match((dev as { report: string }).report, /28444/);
  assert.deepEqual(afterSheet({ status: 'failed', code: 'no-activity', message: 'x' }), { kind: 'browser' });
  assert.deepEqual(afterSheet({ status: 'signed-in', idToken: '', rawNonce: 'n' }), { kind: 'browser', report: 'empty-token' });
  assert.ok((afterSheet({ status: 'failed', code: 'c', message: 'm'.repeat(1000) }) as { report: string }).report.length <= 300);
});

test('Supabase refusing the token falls back to the browser; no connection is an error', () => {
  assert.equal(afterSupabase(null), 'signed-in');
  assert.equal(afterSupabase({ status: 400 }), 'browser'); // e.g. "Unacceptable audience in id_token"
  assert.equal(afterSupabase({ status: 422 }), 'browser');
  assert.equal(afterSupabase({ status: 500 }), 'error');
  assert.equal(afterSupabase({}), 'error'); // fetch failed: offline
});

test('a second "cancel" from Google\'s sheet within a few minutes opens the browser', () => {
  const t = 1_000_000;
  assert.equal(repeatCancelGoesToBrowser(undefined, t), false);
  assert.equal(repeatCancelGoesToBrowser(t, t + 20_000), true);
  assert.equal(repeatCancelGoesToBrowser(t, t + REPEAT_CANCEL_MS), true);
  assert.equal(repeatCancelGoesToBrowser(t, t + REPEAT_CANCEL_MS + 1), false);
  assert.equal(repeatCancelGoesToBrowser(t, t - 1), false);
});
