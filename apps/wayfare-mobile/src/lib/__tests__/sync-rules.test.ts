import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mayReconcile, shouldApplyRemote, shouldAutoSync } from '../syncRules';

test('empty cloud result removes local copies only when access was verified', () => {
  assert.equal(mayReconcile(3, false), true);
  assert.equal(mayReconcile(0, true), true, 'last item deleted on another phone');
  assert.equal(mayReconcile(0, false), false, 'could be an expired session, keep local rows');
});

test('remote wins only when newer and local has no pending edits', () => {
  assert.equal(shouldApplyRemote(null, '2026-01-01'), true);
  assert.equal(shouldApplyRemote({ sync_status: 'pending', updated_at: '2020-01-01' }, '2026-01-01'), false);
  assert.equal(shouldApplyRemote({ sync_status: 'synced', updated_at: '2026-01-02' }, '2026-01-01'), false);
  assert.equal(shouldApplyRemote({ sync_status: 'synced', updated_at: '2026-01-01' }, '2026-01-02'), true);
});

test('background auto-sync only when in front, idle, something waiting and not too soon', () => {
  const base = { appState: 'active', syncing: false, waiting: 2, sinceLastAutoMs: 61_000 };
  assert.equal(shouldAutoSync(base), true);
  assert.equal(shouldAutoSync({ ...base, appState: 'background' }), false);
  assert.equal(shouldAutoSync({ ...base, syncing: true }), false);
  assert.equal(shouldAutoSync({ ...base, waiting: 0 }), false);
  assert.equal(shouldAutoSync({ ...base, sinceLastAutoMs: 20_000 }), false);
});
