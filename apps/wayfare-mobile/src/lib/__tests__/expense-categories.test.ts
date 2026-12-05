import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryIcon, categoryLabel, EXPENSE_CATEGORIES, noteAfterCategoryPick } from '../expenseCategories';

test('expense categories read as their names, also unknown ones', () => {
  assert.equal(categoryLabel('permit'), 'Permits');
  assert.equal(categoryLabel('activity'), 'Activities');
  assert.equal(categoryLabel('settlement'), 'Settlement');
  assert.equal(categoryLabel(''), 'Others');
  assert.equal(categoryLabel('other'), 'Others');
  // Gear is no longer offered, but older money saved under it still reads as Gear.
  assert.equal(categoryLabel('gear'), 'Gear');
  assert.equal(categoryIcon('gear'), 'bag-personal-outline');
  assert.equal(categoryIcon('food'), 'silverware-fork-knife');
  assert.equal(categoryIcon('mystery'), 'cash');
});

test('picking another category updates a note that was only the earlier category name', () => {
  assert.equal(noteAfterCategoryPick('', 'food'), 'Food');
  assert.equal(noteAfterCategoryPick('  ', 'stay'), 'Stay');
  assert.equal(noteAfterCategoryPick('Food', 'stay'), 'Stay');
  assert.equal(noteAfterCategoryPick('Permits', 'activity'), 'Activities');
  assert.equal(noteAfterCategoryPick('Food', 'other'), 'Others');
  assert.equal(noteAfterCategoryPick('Other', 'food'), 'Food');
  assert.equal(noteAfterCategoryPick('Gear', 'food'), 'Food');
  // Your own words stay, whatever you pick.
  assert.equal(noteAfterCategoryPick('Dinner at the beach', 'stay'), 'Dinner at the beach');
  assert.equal(noteAfterCategoryPick('Food stall', 'stay'), 'Food stall');
});

test('Others is offered fourth and Gear is not offered any more', () => {
  assert.deepEqual(EXPENSE_CATEGORIES.map(c => c.label).slice(0, 4), ['Food', 'Stay', 'Transport', 'Others']);
  assert.ok(!EXPENSE_CATEGORIES.some(c => c.value === 'gear'));
});
