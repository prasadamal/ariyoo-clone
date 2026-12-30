import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

type Currency = typeof import('../currency');
type Loader = { _load: (name: string, ...rest: unknown[]) => unknown };
const loader = Module as unknown as Loader;
const STORED = 'wayfare_fx_rates_v1';

/** One phone: its small storage and what the internet answers. All test files share one process, so the
 *  stand-ins are only in place while the app's code runs. */
function phone() {
  const stored = new Map<string, string>();
  const asked: string[] = [];
  const storage = { getItem: async (k: string) => stored.get(k) ?? null, setItem: async (k: string, v: string) => void stored.set(k, v) };
  /** The app opens with nothing in memory and asks for rates; `answers` is by host, a missing one is down. */
  const rates = async (answers: Record<string, unknown>) => using(answers, c => c.getRates());
  const using = async <T,>(answers: Record<string, unknown>, use: (c: Currency) => Promise<T>): Promise<T> => {
    const realLoad = loader._load;
    const realFetch = globalThis.fetch;
    loader._load = (name, ...rest) => (name === '@react-native-async-storage/async-storage' ? { __esModule: true, default: storage } : realLoad.call(loader, name, ...rest));
    globalThis.fetch = (async (input: string) => {
      asked.push(input);
      const { host } = new URL(input);
      if (!(host in answers)) throw new TypeError('Network request failed');
      return new Response(JSON.stringify(await answers[host]), { status: 200 });
    }) as typeof fetch;
    try {
      delete require.cache[require.resolve('../currency')];
      return await use(require('../currency') as Currency);
    } finally {
      loader._load = realLoad;
      globalThis.fetch = realFetch;
      delete require.cache[require.resolve('../currency')];
    }
  };
  return { stored, asked, rates, using };
}

const main = { result: 'success', rates: { USD: 1, INR: 90 } };
// As frankfurter.dev/v1 answers: the base currency is not in its own list.
const backup = { amount: 1, base: 'USD', date: '2026-12-22', rates: { INR: 89.5, EUR: 0.9 } };

test('rates come from the main service, under the name its credit goes with', async () => {
  const p = phone();
  const got = await p.rates({ 'open.er-api.com': main, 'api.frankfurter.dev': backup });
  assert.equal(got?.source, 'ExchangeRate-API');
  assert.equal(got?.rates.INR, 90);
  assert.deepEqual(p.asked, ['https://open.er-api.com/v6/latest/USD']);
});

test('the main service being down or refusing: the backup answers, with the dollar added', async () => {
  for (const refused of [{}, { 'open.er-api.com': { result: 'error' } }]) {
    const p = phone();
    const got = await p.rates({ ...refused, 'api.frankfurter.dev': backup });
    assert.equal(got?.source, 'European Central Bank');
    assert.deepEqual(got?.rates, { USD: 1, INR: 89.5, EUR: 0.9 });
    assert.equal(p.asked[1], 'https://api.frankfurter.dev/v1/latest?base=USD');
  }
});

test('both down: saved rates still convert however old; with none saved there are simply none', async () => {
  const p = phone();
  assert.equal(await p.rates({}), null);
  await p.rates({ 'open.er-api.com': main });
  p.stored.set(STORED, JSON.stringify({ ...JSON.parse(p.stored.get(STORED)!), fetchedAt: '2026-01-01T00:00:00.000Z' }));
  assert.equal((await p.rates({}))?.rates.INR, 90);
});

const old = (stored: Map<string, string>, INR = 80) => stored.set(STORED, JSON.stringify({ rates: { USD: 1, INR }, fetchedAt: '2026-01-01T00:00:00.000Z', source: 'ExchangeRate-API' }));

test('nothing on the phone waits for the internet: the kept rates come at once, newer ones are told later, asked for once', async () => {
  const p = phone();
  old(p.stored);
  let answer: (rates: unknown) => void = () => undefined;
  await p.using({ 'open.er-api.com': new Promise(resolve => (answer = resolve)) }, async c => {
    const told: number[] = [];
    const stop = c.onRates(r => void told.push(r.rates.INR));
    assert.equal((await c.ratesNow())?.rates.INR, 80);
    assert.equal((await c.ratesNow())?.rates.INR, 80);
    const waited = c.getRates();
    assert.deepEqual(told, []);
    answer(main);
    assert.equal((await waited)?.rates.INR, 90);
    assert.deepEqual(told, [90]);
    assert.equal(p.asked.length, 1, 'three asked at once, one question');
    assert.equal((await c.ratesNow())?.rates.INR, 90);
    stop();
    await c.getRates(true);
    assert.deepEqual(told, [90], 'a page that was left is told nothing');
  });
});

test('without signal the rates are not asked for again with every page; a pull to refresh always asks', async () => {
  const p = phone();
  old(p.stored);
  await p.using({}, async c => {
    assert.equal((await c.getRates())?.rates.INR, 80);
    const tries = p.asked.length;
    for (let i = 0; i < 5; i++) assert.equal((await c.ratesNow())?.rates.INR, 80);
    assert.equal(p.asked.length, tries);
    assert.equal((await c.getRates(true))?.rates.INR, 80);
    assert.ok(p.asked.length > tries);
  });
  const empty = phone();
  await empty.using({}, async c => assert.equal(await c.ratesNow(), null));
});
