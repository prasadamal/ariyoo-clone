import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryIcon, categoryLabel, noteAfterCategoryPick } from '../expenseCategories';

test('expense categories read as their names, also unknown ones', () => {
  assert.equal(categoryLabel('permit'), 'Permits');
  assert.equal(categoryLabel('activity'), 'Activities');
  assert.equal(categoryLabel('settlement'), 'Settlement');
  assert.equal(categoryLabel(''), 'Other');
  assert.equal(categoryIcon('food'), 'silverware-fork-knife');
  assert.equal(categoryIcon('mystery'), 'cash');
});

test('picking another category updates a note that was only the earlier category name', () => {
  assert.equal(noteAfterCategoryPick('', 'food'), 'Food');
  assert.equal(noteAfterCategoryPick('  ', 'stay'), 'Stay');
  assert.equal(noteAfterCategoryPick('Food', 'stay'), 'Stay');
  assert.equal(noteAfterCategoryPick('Permits', 'activity'), 'Activities');
  // Your own words stay, whatever you pick.
  assert.equal(noteAfterCategoryPick('Dinner at the beach', 'stay'), 'Dinner at the beach');
  assert.equal(noteAfterCategoryPick('Food stall', 'stay'), 'Food stall');
});
