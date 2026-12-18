import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coarse, fetchCurrentWeather, fetchForecast } from '../weather';

test('coordinates are rounded to about a kilometre', () => {
  assert.equal(coarse(15.498765), 15.5);
  assert.equal(coarse(73.82734), 73.83);
  assert.equal(coarse(-33.86882), -33.87);
});

test('weather requests never carry the exact spot', async () => {
  const seen: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    seen.push(String(url));
    return { ok: false } as Response;
  }) as typeof fetch;
  try {
    await fetchCurrentWeather(15.498765, 73.827341);
    await fetchForecast(15.498765, 73.827341, 3);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(seen.length, 2);
  for (const url of seen) {
    assert.match(url, /latitude=15\.5&longitude=73\.83&/);
    assert.doesNotMatch(url, /15\.4987|73\.8273/);
  }
});
