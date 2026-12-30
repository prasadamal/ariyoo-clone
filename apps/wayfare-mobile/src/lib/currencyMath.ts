/** Pure currency helpers. Rates are "units per 1 USD" (open.er-api.com convention). */

export type Rates = Record<string, number>;

export const POPULAR_CURRENCIES = [
  'INR', 'USD', 'EUR', 'GBP', 'NPR', 'THB', 'IDR', 'LKR', 'VND', 'AED', 'SGD', 'MYR', 'JPY', 'AUD', 'BTN', 'CAD', 'CHF',
] as const;

/** The currencies to choose from, with these in front when they aren't popular ones (Morocco: MAD). */
export function currencyChoices(...also: (string | undefined)[]): string[] {
  return [...new Set([...also.filter((c): c is string => !!c && !(POPULAR_CURRENCIES as readonly string[]).includes(c)), ...POPULAR_CURRENCIES])];
}

const SYMBOLS: Record<string, string> = {
  INR: '₹', USD: '$', EUR: '€', GBP: '£', JPY: '¥', THB: '฿', VND: '₫', NPR: 'रू', LKR: 'Rs', IDR: 'Rp',
  AED: 'AED ', SGD: 'S$', MYR: 'RM', AUD: 'A$', CAD: 'C$', CHF: 'CHF ', BTN: 'Nu.',
};

export function currencySymbol(code: string) {
  return SYMBOLS[code.toUpperCase()] ?? `${code.toUpperCase()} `;
}

/** Converts using USD-based rates; returns null when either currency is unknown. */
export function convert(amount: number, from: string, to: string, rates: Rates): number | null {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return amount;
  const rf = f === 'USD' ? 1 : rates[f];
  const rt = t === 'USD' ? 1 : rates[t];
  if (!rf || !rt) return null;
  return (amount / rf) * rt;
}

const ZERO_DECIMAL = new Set(['JPY', 'VND', 'IDR', 'KRW']);

/**
 * Money for display. Totals round amounts of 1,000 and more to whole units (₹1,235); `exact` keeps
 * the paise for one expense the person typed (₹1,234.50), so what they confirm is what they wrote.
 */
export function formatMoney(amount: number, currency: string, opts: { compact?: boolean; exact?: boolean } = {}) {
  const code = currency.toUpperCase();
  const sym = currencySymbol(code);
  const abs = Math.abs(amount);
  let body: string;
  if (opts.compact && abs >= 100000) {
    const trim = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, ''));
    if (code === 'INR') body = abs < 10000000 ? `${trim(abs / 100000)}L` : `${trim(abs / 10000000)}Cr`;
    else body = abs < 1e6 ? `${trim(abs / 1000)}k` : abs < 1e9 ? `${trim(abs / 1e6)}M` : `${trim(abs / 1e9)}B`;
  } else {
    const whole = Math.abs(abs - Math.round(abs)) < 0.005;
    const decimals = ZERO_DECIMAL.has(code) || whole || (abs >= 1000 && !opts.exact) ? 0 : 2;
    body = abs.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  return `${amount < 0 ? '-' : ''}${sym}${body}`;
}

/** Sums mixed-currency amounts into one target currency; unknown currencies are reported. */
export function sumInCurrency(items: { amount: number; currency: string }[], target: string, rates: Rates | null) {
  let total = 0;
  const unconverted = new Set<string>();
  for (const it of items) {
    if (it.currency.toUpperCase() === target.toUpperCase()) {
      total += it.amount;
      continue;
    }
    const v = rates ? convert(it.amount, it.currency, target, rates) : null;
    if (v == null) unconverted.add(it.currency.toUpperCase());
    else total += v;
  }
  return { total, unconverted: Array.from(unconverted) };
}

export type MoneyAmount = { amount: number; currency: string };

/**
 * Splits a per-currency spend map into one converted total plus the amounts that could not be
 * converted (no exchange rate yet), so screens can say "₹1,000 + $50" instead of a short total.
 */
export function splitSpend(byCurrency: Record<string, number>, target: string, rates: Rates | null) {
  const items = Object.entries(byCurrency).map(([currency, amount]) => ({ currency, amount }));
  const { total, unconverted } = sumInCurrency(items, target, rates);
  const pending: MoneyAmount[] = unconverted
    .map(code => ({
      currency: code,
      amount: items.filter(i => i.currency.toUpperCase() === code).reduce((sum, i) => sum + i.amount, 0),
    }))
    .filter(p => p.amount !== 0);
  return { total, pending };
}

/** "$50 + €20" for amounts still waiting on an exchange rate. */
export function formatPendingMoney(pending: MoneyAmount[], opts: { compact?: boolean } = {}) {
  return pending.map(p => formatMoney(p.amount, p.currency, opts)).join(' + ');
}

/**
 * Spending as one line in the journey's currency, the way the cover's bar shows it: "₹4.2k", or
 * "₹4.2k + $50" when some amounts have no exchange rate yet. Empty when nothing was spent.
 */
export function formatSpendLine(total: number, currency: string, pending: MoneyAmount[] = []): string {
  const extra = formatPendingMoney(pending, { compact: true });
  if (total > 0) return extra ? `${formatMoney(total, currency, { compact: true })} + ${extra}` : formatMoney(total, currency, { compact: true });
  return extra;
}
