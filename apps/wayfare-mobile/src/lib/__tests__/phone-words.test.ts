import assert from 'node:assert/strict';
import test from 'node:test';
import { phoneWords, rateLink } from '../phoneWordsRules';

test("an iPhone never reads Android's words", () => {
  for (const words of Object.values(phoneWords('ios'))) assert.doesNotMatch(words, /android|fingerprint|pattern|\bPIN\b/i);
  assert.match(phoneWords('android').lateReminder, /Android may show it/);
  assert.match(phoneWords('android').unlock, /fingerprint/);
});

test('Rate Wayfare opens the phone’s own store, and waits for the App Store number on iPhone', () => {
  const play = 'https://play.google.com/store/apps/details?id=app.ariyoo.wayfare';
  assert.equal(rateLink('android', play, ''), play);
  assert.equal(rateLink('ios', play, ''), null);
  assert.equal(rateLink('ios', play, 'REPLACE_ME'), null);
  assert.equal(rateLink('ios', play, '6745123456'), 'https://apps.apple.com/app/id6745123456?action=write-review');
});
