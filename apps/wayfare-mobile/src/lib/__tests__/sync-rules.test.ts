import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTO_SYNC_MAX_GAP_MS, mayReconcile, nextAutoSyncGap, shouldApplyRemote, shouldAutoSync } from '../syncRules';

test('empty cloud result removes local copies only when access was verified', () => {
  assert.equal(mayReconcile(3, false), true);
  assert.equal(mayReconcile(0, true), true, 'last item deleted on another phone');
  assert.equal(mayReconcile(0, false), false, 'could be an expired session, keep local rows');
});

test('a backed-up copy follows the cloud when they differ; unsynced edits always stay', () => {
  assert.equal(shouldApplyRemote(null, '2026-01-01'), true);
  assert.equal(shouldApplyRemote({ sync_status: 'pending', updated_at: '2020-01-01' }, '2026-01-01'), false);
  assert.equal(shouldApplyRemote({ sync_status: 'synced', updated_at: '2026-01-01' }, '2026-01-02'), true);
  // Another phone pushed an older offline edit last: this phone takes it too, so both agree.
  assert.equal(shouldApplyRemote({ sync_status: 'synced', updated_at: '2026-01-02' }, '2026-01-01'), true);
  // The same version (the cloud writes microseconds, the phone milliseconds): nothing to do.
  assert.equal(shouldApplyRemote({ sync_status: 'synced', updated_at: '2026-12-10T09:53:30.134Z' }, '2026-12-10T09:53:30.134+00:00'), false);
  assert.equal(shouldApplyRemote({ sync_status: 'synced', updated_at: '2026-01-01' }, null), false);
});

test('background auto-sync only when in front, idle, something waiting and not too soon', () => {
  const base = { appState: 'active', syncing: false, waiting: 2, sinceLastAutoMs: 61_000 };
  assert.equal(shouldAutoSync(base), true);
  assert.equal(shouldAutoSync({ ...base, appState: 'background' }), false);
  assert.equal(shouldAutoSync({ ...base, syncing: true }), false);
  assert.equal(shouldAutoSync({ ...base, waiting: 0 }), false);
  assert.equal(shouldAutoSync({ ...base, sinceLastAutoMs: 20_000 }), false);
});

test('failed automatic syncs back off (1, 2, 4 … 10 minutes); a clean one resets to a minute', () => {
  let gap = 60_000;
  const seen: number[] = [];
  for (let i = 0; i < 7; i++) { gap = nextAutoSyncGap(gap, false); seen.push(gap / 60_000); }
  assert.deepEqual(seen, [2, 4, 8, 10, 10, 10, 10]);
  assert.equal(nextAutoSyncGap(AUTO_SYNC_MAX_GAP_MS, true), 60_000);
  assert.equal(shouldAutoSync({ appState: 'active', syncing: false, waiting: 1, sinceLastAutoMs: 61_000, gapMs: 120_000 }), false);
  assert.equal(shouldAutoSync({ appState: 'active', syncing: false, waiting: 1, sinceLastAutoMs: 121_000, gapMs: 120_000 }), true);
});
