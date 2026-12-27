import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELD_GRACE_MS, holdLock, isLockHeld, LOCK_GRACE_MS, lockIsOn, mayTurnLockOff, shouldLockOnReturn } from '../lockHold';

test('taking photos from Wayfare does not lock it; leaving the phone with the camera open does', () => {
  assert.equal(shouldLockOnReturn(5 * 60_000, true), false);
  assert.equal(shouldLockOnReturn(HELD_GRACE_MS, true), true);
});

test('a lock setting that cannot be read counts as on', async () => {
  const answers = (...list: (boolean | null)[]) => async () => {
    const next = list.shift();
    if (next == null) throw new Error('storage');
    return next;
  };
  assert.equal(await lockIsOn(answers(false)), false);
  assert.equal(await lockIsOn(answers(null, false)), false, 'the second try answered');
  assert.equal(await lockIsOn(answers(null, null)), true);
});

test('the lock goes off after a check; without one only when the phone has nothing to check with', async () => {
  const check = (ok: boolean) => async () => ok;
  assert.equal(await mayTurnLockOff(true, check(false)), false);
  assert.equal(await mayTurnLockOff(true, check(true)), true);
  assert.equal(await mayTurnLockOff(null, check(false)), false, 'the phone did not answer');
  assert.equal(await mayTurnLockOff(false, check(false)), true);
});

test('a quick trip out (share sheet, UPI app) stays unlocked; a longer absence locks', () => {
  assert.equal(shouldLockOnReturn(5_000, false), false);
  assert.equal(shouldLockOnReturn(LOCK_GRACE_MS, false), true);
});

test('the hold is on while the picker is open', async () => {
  let during = false;
  await holdLock(async () => {
    during = isLockHeld();
  });
  assert.equal(during, true);
});
