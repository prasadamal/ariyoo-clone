import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalState } from '../stateNames';

test('different spellings of one state become one name', () => {
  assert.equal(canonicalState('Keralam'), 'Kerala');
  assert.equal(canonicalState(' kerala '), 'Kerala');
  assert.equal(canonicalState('Kerala'), 'Kerala');
  assert.equal(canonicalState('Orissa'), 'Odisha');
  assert.equal(canonicalState('National Capital Territory of Delhi'), 'Delhi');
  assert.equal(canonicalState('Goa'), 'Goa');
  assert.equal(canonicalState(null), '');
});
