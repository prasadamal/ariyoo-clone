import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMoney, formatPendingMoney, formatSpendLine, splitSpend } from '../currencyMath';

const rates = { USD: 1, INR: 83, IDR: 16000 };

test('journey tile spending matches the cover after a currency change', () => {
  // Money spent in rupees, then the journey switched to rupiah: one total in rupiah, as on the cover.
  const spend = splitSpend({ INR: 830, IDR: 50000 }, 'IDR', rates);
  assert.equal(formatSpendLine(spend.total, 'IDR', spend.pending), formatMoney(spend.total, 'IDR', { compact: true }));
});

test('amounts with no exchange rate yet are listed after the total', () => {
  const spend = splitSpend({ INR: 1000, XYZ: 5 }, 'INR', rates);
  assert.equal(formatSpendLine(spend.total, 'INR', spend.pending), `${formatMoney(1000, 'INR', { compact: true })} + ${formatPendingMoney(spend.pending, { compact: true })}`);
});

test('nothing spent gives an empty line', () => {
  assert.equal(formatSpendLine(0, 'INR', []), '');
});
