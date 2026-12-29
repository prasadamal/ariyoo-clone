import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEVICE, kindOfDevice } from '../../lib/device';
import { messageLink } from '../messageLink';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

test('the apps always say "this phone"; a browser says what it runs on', () => {
  assert.equal(DEVICE, 'phone'); // no page here, as in the apps
  assert.equal(kindOfDevice({ userAgent: IPHONE, maxTouchPoints: 5 }), 'phone');
  assert.equal(kindOfDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0 Mobile Safari/537.36' }), 'phone');
  assert.equal(kindOfDevice({ userAgent: MAC, maxTouchPoints: 5 }), 'phone'); // an iPad
  assert.equal(kindOfDevice({ userAgent: MAC, maxTouchPoints: 0 }), 'computer');
  assert.equal(kindOfDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36', maxTouchPoints: 10 }), 'computer');
});

test('a text to one or several people opens on iPhones and on Android', () => {
  assert.equal(messageLink(['+919999900000'], 'SOS & help', true), 'sms:+919999900000&body=SOS%20%26%20help');
  assert.equal(messageLink(['+91 1', '+91 2'], 'hi', true), 'sms:/open?addresses=%2B91%201,%2B91%202&body=hi');
  assert.equal(messageLink(['+911', '+912'], 'hi', false), 'sms:+911,+912?body=hi');
});
