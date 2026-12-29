import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { readTowns, townAt } from '../townRules';

const towns = readTowns(JSON.parse(readFileSync(join(__dirname, '../../../public/data/towns.json'), 'utf8')));
const at = (lat: number, lng: number) => {
  const t = townAt(towns, lat, lng);
  return t && [t.name, t.region, t.country].join(', ');
};

test('places people write from', () => {
  assert.equal(at(18.922, 72.8347), 'Mumbai, Maharashtra, IN'); // Gateway of India
  assert.equal(at(19.1197, 72.9051), 'Mumbai, Maharashtra, IN'); // Powai, a part of it
  assert.equal(at(12.9767, 77.5713), 'Bengaluru, Karnataka, IN');
  assert.equal(at(34.1526, 77.5771), 'Leh, Ladakh, IN');
  assert.equal(at(10.0889, 77.0595), 'Munnar, Kerala, IN');
  assert.equal(at(28.5355, 77.391), 'Noida, Uttar Pradesh, IN'); // not Delhi, a few km on
  assert.equal(at(32.2276, 78.071), 'Kaza, Himachal Pradesh, IN');
  assert.equal(at(15.01, 74.0232), 'Palolem, Goa, IN');
  assert.equal(at(27.7172, 85.324), 'Kathmandu, Bagmati Province, NP');
  assert.equal(at(48.8584, 2.2945), 'Paris, Île-de-France, FR');
  assert.equal(at(40.758, -73.9855)?.endsWith('New York, US'), true);
});

test('no town is made up where there is none', () => {
  assert.equal(at(-40, -120), null); // the Pacific
  assert.equal(at(Number.NaN, 77), null);
});

test('across the line where the days change', () => {
  const fiji = readTowns([['FJ', 'Northern', 'Somosomo,-1677,-17997']]);
  assert.deepEqual(townAt(fiji, -16.77, 179.98), { name: 'Somosomo', region: 'Northern', country: 'FJ' });
});

test('looking a place up is quick enough to do while tapping', () => {
  const start = Date.now();
  for (let i = 0; i < 20; i++) townAt(towns, 20 + i / 10, 77);
  assert.ok(Date.now() - start < 2000);
});
