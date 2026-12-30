import { useEffect, useState } from 'react';
import { onRates, ratesNow, type RatesSnapshot } from '../lib/currency';

/** Exchange rates for sums on a page: the kept ones at once, newer ones when they come. Null while there are none. */
export function useRates(): RatesSnapshot | null {
  const [rates, setRates] = useState<RatesSnapshot | null>(null);
  useEffect(() => {
    let alive = true;
    const stop = onRates(setRates);
    void ratesNow().then(kept => alive && kept && setRates(now => now ?? kept));
    return () => {
      alive = false;
      stop();
    };
  }, []);
  return rates;
}
