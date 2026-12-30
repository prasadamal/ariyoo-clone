import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Rates } from './currencyMath';
import { EXTRA_LIMIT_MS, withTimeLimit } from './timeLimit';

const CACHE_KEY = 'wayfare_fx_rates_v1';
/** The main source's name; screens showing its rates add its credit (ui/DataCredit). */
export const EXCHANGE_RATE_API = 'ExchangeRate-API';
const MAX_AGE_MS = 12 * 3600_000;

export type RatesSnapshot = { rates: Rates; fetchedAt: string; source: string };

let memory: RatesSnapshot | null = null;

async function readCache(): Promise<RatesSnapshot | null> {
  if (memory) return memory;
  const raw = await AsyncStorage.getItem(CACHE_KEY);
  if (!raw) return null;
  try {
    memory = JSON.parse(raw) as RatesSnapshot;
    return memory;
  } catch {
    return null;
  }
}

const quickFetch = withTimeLimit((input, init) => fetch(input, init), EXTRA_LIMIT_MS);

async function fetchFresh(): Promise<RatesSnapshot | null> {
  // Primary: open.er-api.com (≈160 currencies incl. NPR, LKR, VND). Fallback: ECB via Frankfurter.
  try {
    const res = await quickFetch('https://open.er-api.com/v6/latest/USD');
    if (res.ok) {
      const json = await res.json();
      if (json?.result === 'success' && json.rates) {
        return { rates: json.rates as Rates, fetchedAt: new Date().toISOString(), source: EXCHANGE_RATE_API };
      }
    }
  } catch {
    // try fallback
  }
  try {
    const res = await quickFetch('https://api.frankfurter.dev/v1/latest?base=USD');
    if (res.ok) {
      const json = await res.json();
      if (json?.rates) {
        return {
          rates: { USD: 1, ...(json.rates as Rates) },
          fetchedAt: new Date().toISOString(),
          source: 'European Central Bank',
        };
      }
    }
  } catch {
    // offline
  }
  return null;
}

const isFresh = (kept: RatesSnapshot) => Date.now() - new Date(kept.fetchedAt).getTime() < MAX_AGE_MS;

/** Told when newer rates arrive (screens showing sums). */
const waiting = new Set<(rates: RatesSnapshot) => void>();
/** The question under way: several screens asking at once ask once. */
let coming: Promise<RatesSnapshot | null> | null = null;
let failedAt = 0;
/** Without signal it isn't tried again with every screen that opens. */
const REST_MS = 60_000;

/** Newest rates, kept for the next time; null when none could be had. */
function refresh(): Promise<RatesSnapshot | null> {
  coming ??= fetchFresh()
    .then(async next => {
      failedAt = next ? 0 : Date.now();
      if (!next) return null;
      memory = next;
      // No room to keep them: they still count until Wayfare is closed.
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next)).catch(() => undefined);
      for (const tell of [...waiting]) tell(next);
      return next;
    })
    .finally(() => {
      coming = null;
    });
  return coming;
}

/** Cached exchange rates (refreshed every 12h when online; stale cache beats nothing offline). Waits for the newer ones. */
export async function getRates(forceRefresh = false): Promise<RatesSnapshot | null> {
  const cached = await readCache();
  if (cached && isFresh(cached) && !forceRefresh) return cached;
  return (await refresh()) ?? cached;
}

/**
 * The rates kept on the phone, however old, at once. Newer ones are asked for beside it: nothing that is on the phone already
 * (the journeys, a budget) waits for the internet. `onRates` tells when they came.
 */
export async function ratesNow(): Promise<RatesSnapshot | null> {
  const cached = await readCache().catch(() => null);
  if (!(cached && isFresh(cached)) && Date.now() - failedAt > REST_MS) void refresh();
  return cached;
}

/** Calls `tell` whenever newer rates arrive. Returns how to stop. */
export function onRates(tell: (rates: RatesSnapshot) => void): () => void {
  waiting.add(tell);
  return () => void waiting.delete(tell);
}
