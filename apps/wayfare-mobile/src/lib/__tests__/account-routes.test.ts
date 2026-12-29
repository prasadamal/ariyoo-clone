import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { needsAccount } from '../accountRoutes';

test('the journal needs an account; signing in and links from other people do not', () => {
  for (const s of ['(tabs)', 'settings', 'trip', 'trips', 'entry', 'find', 'shared', 'wrapped', 'passport', 'safety']) assert.ok(needsAccount(s), s);
  for (const s of [undefined, 'onboarding', 'login', 'register', 'forgot-password', 'reset-password', 'auth-callback', 'share', 'live', 'invite']) assert.ok(!needsAccount(s), String(s));
});

test('every screen that opens without an account still exists', () => {
  const screens = readdirSync(path.resolve(__dirname, '../../../app')).map(f => f.replace(/\.tsx?$/, ''));
  for (const s of ['onboarding', 'login', 'register', 'forgot-password', 'reset-password', 'auth-callback', 'share', 'live', 'invite', 'quick', 'guidelines', 'feedback']) assert.ok(screens.includes(s), s);
});
