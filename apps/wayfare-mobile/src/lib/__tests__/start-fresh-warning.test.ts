import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startFreshWarning } from '../startFreshWarning';

test('nothing to lose: no warning (it all comes back from the cloud)', () => {
  assert.equal(startFreshWarning({ trips: 0, moments: 0, changes: 0 }), null);
});

test('says what would be lost, in words', () => {
  assert.match(startFreshWarning({ trips: 2, moments: 14, changes: 30 })!, /^2 journeys and 14 moments from the other account are only on this phone/);
  assert.match(startFreshWarning({ trips: 1, moments: 0, changes: 1 })!, /^1 journey from the other account is only/);
  assert.match(startFreshWarning({ trips: 0, moments: 1, changes: 1 })!, /^1 moment from the other account is only/);
  assert.match(startFreshWarning({ trips: 1, moments: 1, changes: 2 })!, /^1 journey and 1 moment .* are only/);
  // Only an expense or a plan waiting: still a warning.
  assert.match(startFreshWarning({ trips: 0, moments: 0, changes: 3 })!, /^Some changes from the other account are only/);
  assert.match(startFreshWarning({ trips: 3, moments: 0, changes: 3 })!, /deletes them for good/);
});
