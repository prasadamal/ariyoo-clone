import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveJournalOwnership } from '../ownership';

const untouched = async () => { assert.fail('nothing to clear'); };

test('existing journals are never adopted by another account', async () => {
  let adopted = false;
  const result = await resolveJournalOwnership('new', () => true, {
    owner: async () => 'old', count: async () => 1, clear: untouched, adopt: async () => { adopted = true; },
  });
  assert.equal(result, 'conflict');
  assert.equal(adopted, false);
});
test('account switch during a read prevents adoption', async () => {
  let current = true;
  let adopted = false;
  const result = await resolveJournalOwnership('old', () => current, {
    owner: async () => { current = false; return null; }, count: async () => 0, clear: untouched, adopt: async () => { adopted = true; },
  });
  assert.equal(result, 'stale');
  assert.equal(adopted, false);
});
test('storage failure is not treated as an empty journal', async () => {
  await assert.rejects(resolveJournalOwnership('new', () => true, {
    owner: async () => 'old', count: async () => { throw new Error('disk unavailable'); }, clear: untouched,
    adopt: async () => { assert.fail('must not adopt'); },
  }), /disk unavailable/);
});
test('an empty journal changes owner once its count is confirmed, and after the last person\'s details are gone', async () => {
  const steps: string[] = [];
  assert.equal(await resolveJournalOwnership('new', () => true, {
    owner: async () => 'old',
    count: async () => { steps.push('count'); return 0; },
    clear: async () => { steps.push('clear'); },
    adopt: async id => { steps.push(`adopt ${id}`); },
  }), 'ready');
  assert.deepEqual(steps, ['count', 'clear', 'adopt new']);
});
test('details that could not be removed keep the next account out', async () => {
  await assert.rejects(resolveJournalOwnership('new', () => true, {
    owner: async () => 'old', count: async () => 0, clear: async () => { throw new Error('still there'); },
    adopt: async () => { assert.fail('must not adopt'); },
  }), /still there/);
});
test('your own account, and a journal begun without one, keep everything', async () => {
  for (const owner of ['me', null]) {
    assert.equal(await resolveJournalOwnership('me', () => true, { owner: async () => owner, count: async () => 0, clear: untouched, adopt: async () => undefined }), 'ready');
  }
});
