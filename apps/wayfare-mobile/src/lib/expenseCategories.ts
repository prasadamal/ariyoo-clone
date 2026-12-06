/** Expense categories, and how they read on screen (pure, unit-tested). */

/** What you can pick when adding money spent. "Others" sits fourth so it shows without scrolling. */
export const EXPENSE_CATEGORIES = [
  { value: 'food', label: 'Food', icon: 'silverware-fork-knife' },
  { value: 'stay', label: 'Stay', icon: 'bed-outline' },
  { value: 'transport', label: 'Transport', icon: 'bus' },
  { value: 'other', label: 'Others', icon: 'dots-horizontal' },
  { value: 'permit', label: 'Permits', icon: 'card-account-details-outline' },
  { value: 'activity', label: 'Activities', icon: 'ticket-outline' },
];

/** No longer offered, but money saved under it earlier still reads properly. */
const RETIRED = [{ value: 'gear', label: 'Gear', icon: 'bag-personal-outline' }];
const ALL = [...EXPENSE_CATEGORIES, ...RETIRED];

/** "Permits" for "permit"; an unknown category (an older or newer app's) gets a capital first letter. */
export function categoryLabel(value: string): string {
  const known = ALL.find(c => c.value === value)?.label;
  if (known) return known;
  return value ? value[0].toUpperCase() + value.slice(1) : 'Others';
}

export function categoryIcon(value: string): string {
  return ALL.find(c => c.value === value)?.icon ?? 'cash';
}

/**
 * The "What for" box after picking a category. An empty box takes the category's name; a box that
 * still holds the name of a category picked earlier follows the new pick (so tapping Food, then Stay
 * doesn't save a stay called "Food"). Anything you typed yourself is kept.
 */
export function noteAfterCategoryPick(note: string, category: string): string {
  const typed = note.trim();
  const isLabel = !typed || ALL.some(c => c.label === typed) || typed === 'Other';
  return isLabel ? categoryLabel(category) : note;
}
