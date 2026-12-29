#!/usr/bin/env node
// Makes public/data/towns.json: the towns the web version names a place by (src/web/towns.ts). The result is committed;
// run this again only for a newer list:
//
//   mkdir /tmp/towns && cd /tmp/towns && npm init -y && npm install cities.json@1.1.67 all-the-cities@3.1.0
//   node scripts/make-towns.mjs /tmp/towns/node_modules
//
// Both packages carry GeoNames data (geonames.org, CC BY 4.0; the credit is in Settings): cities.json is the newer list
// with the states' names, all-the-cities adds how many people live there. Around India every place is kept, elsewhere
// those with 3,000 people or more, or with an office of the state or district.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const from = process.argv[2];
if (!from) {
  console.error('Which folder holds cities.json and all-the-cities? See the top of this file.');
  process.exit(1);
}
const read = file => JSON.parse(readFileSync(join(from, 'cities.json', file), 'utf8'));
const towns = read('cities.json');
const states = new Map(read('admin1.json').map(s => [s.code, s.name]));
const counted = createRequire(import.meta.url)(join(from, 'all-the-cities'));

const NEAR_HOME = new Set(['IN', 'NP', 'BT', 'LK', 'BD', 'PK', 'MV']);
// "Manāli" is Manali on every sign and in the phone's own lookup. Latvian and Maori names really have the line.
const plain = (name, country) => (['LV', 'NZ', 'LT'].includes(country) ? name : name.normalize('NFD').replace(/[\u0304\u0323\u0331\u0324]/g, '').normalize('NFC')).replace(/[\s;,|]+/g, ' ').trim();

// Places people travel to that the list doesn't have, or only a larger town far away. [name, state, latitude, longitude]
const ADDED = [
  ['Kaza', 'Himachal Pradesh', 32.23, 78.07], ['Tabo', 'Himachal Pradesh', 32.09, 78.38], ['Kasol', 'Himachal Pradesh', 32.01, 77.31],
  ['Tosh', 'Himachal Pradesh', 32.01, 77.45], ['Keylong', 'Himachal Pradesh', 32.57, 77.03], ['Jispa', 'Himachal Pradesh', 32.64, 77.17],
  ['Chitkul', 'Himachal Pradesh', 31.35, 78.44], ['Kalpa', 'Himachal Pradesh', 31.54, 78.25], ['Sangla', 'Himachal Pradesh', 31.42, 78.26],
  ['Bir', 'Himachal Pradesh', 32.04, 76.72], ['McLeod Ganj', 'Himachal Pradesh', 32.24, 76.32], ['Padum', 'Ladakh', 33.47, 76.88],
  ['Diskit', 'Ladakh', 34.54, 77.56], ['Hunder', 'Ladakh', 34.59, 77.47], ['Korzok', 'Ladakh', 32.97, 78.25], ['Spangmik', 'Ladakh', 33.91, 78.46],
  ['Hanle', 'Ladakh', 32.79, 79.0], ['Lamayuru', 'Ladakh', 34.28, 76.77], ['Gulmarg', 'Jammu and Kashmir', 34.05, 74.38],
  ['Pahalgam', 'Jammu and Kashmir', 34.01, 75.32], ['Sonamarg', 'Jammu and Kashmir', 34.3, 75.29], ['Kedarnath', 'Uttarakhand', 30.73, 79.07],
  ['Badrinath', 'Uttarakhand', 30.74, 79.49], ['Gangotri', 'Uttarakhand', 30.99, 78.94], ['Auli', 'Uttarakhand', 30.53, 79.57],
  ['Munsiyari', 'Uttarakhand', 30.07, 80.24], ['Palolem', 'Goa', 15.01, 74.02], ['Arambol', 'Goa', 15.69, 73.7],
  ['Swaraj Dweep', 'Andaman and Nicobar Islands', 12.0, 92.98], ['Shaheed Dweep', 'Andaman and Nicobar Islands', 11.83, 93.05],
  ['Dhordo', 'Gujarat', 23.83, 69.67], ['Mawlynnong', 'Meghalaya', 25.2, 91.92], ['Dawki', 'Meghalaya', 25.19, 92.02],
  ['Lachung', 'Sikkim', 27.69, 88.74], ['Lachen', 'Sikkim', 27.72, 88.56], ['Pelling', 'Sikkim', 27.3, 88.24],
];
/** Listed under the wrong state. */
const MOVED = { 'IN|Canacona': 'Goa' };

const people = new Map();
const parts = new Set();
for (const c of counted) {
  const [lng, lat] = c.loc.coordinates;
  const key = `${c.country}|${c.name}|${Math.round(lat * 10)}|${Math.round(lng * 10)}`;
  people.set(key, Math.max(people.get(key) ?? 0, c.population));
  // Quarters of a city (Powai): the city names the place, as the phone does.
  if (c.featureCode === 'PPLX') parts.add(key);
}
const byState = new Map();
let kept = 0;
for (const t of towns) {
  const lat = Number(t.lat);
  const lng = Number(t.lng);
  const key = `${t.country}|${t.name}|${Math.round(lat * 10)}|${Math.round(lng * 10)}`;
  if (parts.has(key)) continue;
  const count = people.get(key);
  if (!NEAR_HOME.has(t.country) && (count ?? 0) < 3000) continue;
  const state = `${t.country}|${MOVED[`${t.country}|${t.name}`] ?? plain(states.get(`${t.country}.${t.admin1}`) ?? '', t.country)}`;
  if (!byState.has(state)) byState.set(state, []);
  // How big the town is, as a small number: people = 1000 × 2^size.
  const size = count ? Math.max(0, Math.round(Math.log2(count / 1000))) : 0;
  byState.get(state).push([plain(t.name, t.country), Math.round(lat * 100), Math.round(lng * 100), size]);
  kept++;
}
for (const [name, state, lat, lng] of ADDED) {
  const same = [...byState.values()].flat().some(t => t[0] === name && Math.abs(t[1] - lat * 100) < 6 && Math.abs(t[2] - lng * 100) < 6);
  if (same) continue;
  const list = byState.get(`IN|${state}`) ?? byState.get(`IN|${state.replace(' Islands', '')}`);
  if (!list) throw new Error(`No state ${state}`);
  list.push([name, Math.round(lat * 100), Math.round(lng * 100), 0]);
  kept++;
}
const out = [...byState].sort(([a], [b]) => (a < b ? -1 : 1)).map(([state, list]) => {
  const [country, name] = state.split('|');
  let lat = 0;
  let lng = 0;
  // Each point as the step from the one before: small numbers, which pack well.
  const text = list
    .sort((a, b) => a[1] - b[1] || a[2] - b[2])
    .map(([town, y, x, size]) => {
      const line = `${town},${y - lat},${x - lng},${size || ''}`.replace(/,$/, '');
      lat = y;
      lng = x;
      return line;
    })
    .join(';');
  return [country, name, text];
});
mkdirSync(new URL('../public/data', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/towns.json', import.meta.url), JSON.stringify(out));
console.log(`${kept} towns in ${out.length} states`);
