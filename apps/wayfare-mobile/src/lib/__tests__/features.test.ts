import assert from 'node:assert/strict';
import test from 'node:test';
import { CREW_ENABLED, isHiddenSocialRoute, PARTNERS_ENABLED, SOCIAL_ENABLED } from '../features';

test('Trip Partners is on unless a build switches it off', () => {
  assert.equal(PARTNERS_ENABLED, process.env.EXPO_PUBLIC_WAYFARE_PARTNERS !== '0');
});

test('this version ships with social and crew switched off', () => {
  assert.equal(SOCIAL_ENABLED, false);
  assert.equal(CREW_ENABLED, false);
});

test('crew invite links and social screens are hidden; the journal is not', () => {
  assert.ok(isHiddenSocialRoute(['invite', 'abc123']), 'crew invite link');
  assert.ok(isHiddenSocialRoute(['join', 'ABCD1234']), 'social join code');
  assert.ok(isHiddenSocialRoute(['(tabs)', 'inbox']), 'social tab');
  for (const open of [['(tabs)'], ['(tabs)', 'journal'], ['trip', 'x'], ['trip', 'new'], ['share', 'x'], ['shared'], []]) {
    assert.ok(!isHiddenSocialRoute(open), open.join('/') || '(root)');
  }
});
