import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS } from '../../content/destinations';
import { worldPlaces } from '../../content/worldPlaces';
import { readTowns } from '../../web/townRules';
import { getPlace, inSeason, isValidPlaceKey, matchDestination, placeKeyFor, placeLabel, placeText, popularPlaces, readPlace, searchDestinations, searchPlaces, slugify, tripPlaceName } from '../places';

test('catalog keys are unique, valid and well-formed', () => {
  const keys = DESTINATIONS.map(d => d.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const d of DESTINATIONS) {
    assert.ok(isValidPlaceKey(d.key), d.key);
    assert.ok(d.bestMonths.every(m => m >= 1 && m <= 12), d.key);
    assert.ok(Math.abs(d.lat) <= 90 && Math.abs(d.lng) <= 180, d.key);
    assert.ok(d.budgetPerDayInr[0] <= d.budgetPerDayInr[1], d.key);
  }
});

test('aliases never collide across destinations', () => {
  const seen = new Map<string, string>();
  for (const d of DESTINATIONS) {
    for (const a of [d.key, ...(d.aliases ?? [])]) {
      const prev = seen.get(slugify(a));
      assert.ok(!prev || prev === d.key, `${a} used by ${prev} and ${d.key}`);
      seen.set(slugify(a), d.key);
    }
  }
});

test('slugify', () => {
  assert.equal(slugify('  Spiti   Valley!! '), 'spiti-valley');
  assert.equal(slugify('Café & Crêpes'), 'cafe-and-crepes');
  assert.equal(slugify('a'.repeat(80)).length, 60);
});

test('free text resolves to the same key travellers share', () => {
  assert.equal(placeKeyFor('Kedarkantha Trek'), 'kedarkantha');
  assert.equal(placeKeyFor('kedarkantha'), 'kedarkantha');
  assert.equal(placeKeyFor('Leh'), 'ladakh');
  assert.equal(placeKeyFor('EBC'), 'everest-base-camp');
  assert.equal(placeKeyFor('Old Manali, Himachal'), 'manali');
  assert.equal(placeKeyFor('Ziro Valley Trip'), 'ziro-valley');
  assert.equal(placeKeyFor('  '), null);
  assert.equal(matchDestination('mcleodganj')?.key, 'dharamshala');
});

test('labels and search', () => {
  assert.equal(placeLabel('kedarkantha'), 'Kedarkantha');
  assert.equal(placeLabel('ziro-valley'), 'Ziro Valley');
  assert.equal(searchDestinations({ query: 'kedar' })[0].key, 'kedarkantha');
  assert.ok(searchDestinations({ kind: 'beach' }).every(d => d.kinds.includes('beach')));
  assert.ok(searchDestinations({ month: 1 }).every(d => d.bestMonths.includes(1)));
  assert.ok(inSeason(12).length > 5);
});

// Truly more than 120 km from the nearest town of the list (deserts, parks, far islands). Anything else there is a slip.
const FAR_FROM_TOWNS =
  'aitutaki angel-falls aswan banda-islands bazaruto chobe-national-park churchill coober-pedy darvaza-gas-crater derawan-islands ' +
  'dunhuang el-chalten everest-base-camp-tibet fish-river-canyon jiuzhaigou jokulsarlon kakadu kangaroo-island khovsgol-lake ' +
  'kilpisjarvi lord-howe-island los-roques masirah-island rangiroa seydisfjordur shibam siwa-oasis skeleton-coast sossusvlei svalbard ' +
  'tanna tassili-n-ajjer tufi uluru wakatobi westfjords';
const EVERY = [...DESTINATIONS, ...worldPlaces()];

test('the world list: every country, and many places in it', () => {
  assert.ok(worldPlaces().filter(p => !p.area).length > 1850);
  assert.ok(worldPlaces().filter(p => p.area === 'country').length > 230);
  assert.equal(new Set(EVERY.map(p => p.key)).size, EVERY.length, 'a key is used twice');
  for (const p of EVERY) {
    assert.ok(isValidPlaceKey(p.key), p.key);
    assert.match(p.countryCode, /^[A-Z]{2}$/, p.key);
    assert.match(p.currency, /^[A-Z]{3}$/, p.key);
    assert.ok(p.kinds.length && p.kinds.every(Boolean), `${p.key} has a kind we don't know`);
    assert.equal(p.lat == null, 'area' in p && Boolean(p.area), `${p.key}: only an area has no position`);
  }
});

test('every place lies in its own country', () => {
  const towns = readTowns(JSON.parse(readFileSync(join(__dirname, '../../../public/data/towns.json'), 'utf8')));
  const inCountry = new Map<string, [number, number][]>();
  for (const t of towns.rows) {
    const cc = towns.states[t.state].country;
    if (!inCountry.has(cc)) inCountry.set(cc, []);
    inCountry.get(cc)!.push([t.lat, t.lng]);
  }
  const far: string[] = [];
  for (const p of EVERY) {
    const near = inCountry.get(p.countryCode);
    if (p.lat == null || p.lng == null || !near) continue;
    const squeeze = Math.cos((p.lat * Math.PI) / 180);
    const km = 111 * Math.min(...near.map(([lat, lng]) => Math.hypot(lat - p.lat!, (((lng - p.lng! + 540) % 360) - 180) * squeeze)));
    if (km > 120) far.push(p.key);
  }
  assert.deepEqual(far.sort(), FAR_FROM_TOWNS.split(' '));
});

test('picking any place gives that place back, and typing its name finds it', () => {
  for (const p of EVERY) {
    const read = readPlace(placeText(p));
    assert.equal(read?.place.key, p.key, placeText(p));
    assert.ok(read?.whole, placeText(p));
    assert.equal(getPlace(p.key)?.key, p.key);
    assert.ok(searchPlaces(p.name).some(x => x.key === p.key), `${p.name} (${p.country}) is not among the suggestions for its name`);
  }
});

test('suggestions: places of a country, other spellings, the well known first', () => {
  const names = (q: string) => searchPlaces(q).map(p => p.name);
  assert.equal(names('par').includes('Paris'), true);
  assert.deepEqual(names('japan').slice(0, 1), ['Japan']);
  assert.ok(names('japan').includes('Tokyo'));
  assert.equal(names('zurich')[0], 'Zürich');
  assert.equal(names('ZÜR')[0], 'Zürich');
  assert.equal(names('bengaluru')[0], names('bangalore')[0]);
  assert.equal(names('uk')[0], 'United Kingdom');
  assert.equal(names('leh')[0], 'Ladakh');
  assert.ok(names('kerala').includes('Munnar'));
  assert.deepEqual(names('x'), []);
  assert.deepEqual(names('qqqq'), []);
  assert.equal(popularPlaces().length, 10);
});

test('two places with one name are told apart', () => {
  const granada = searchPlaces('granada').filter(p => p.name === 'Granada');
  assert.deepEqual(granada.map(p => p.countryCode), ['ES', 'NI']);
  assert.deepEqual(granada.map(placeText), ['Granada', 'Granada, Nicaragua']);
  assert.equal(placeKeyFor('La Paz'), 'la-paz');
  assert.equal(getPlace('la-paz')?.country, 'Bolivia');
  assert.equal(matchDestination('Niagara Falls, United States')?.countryCode, 'US');
  assert.equal(matchDestination('Paris, Texas'), undefined);
});

test('what was typed says more than the first place in it', () => {
  assert.equal(placeKeyFor('Vietnam'), 'country-vn');
  assert.equal(getPlace('vietnam')?.name, 'Ha Giang & Northern Vietnam'); // the guide keeps its key
  assert.equal(placeKeyFor('Kerala, India'), 'kerala');
  assert.equal(placeKeyFor('Kukke, Karnataka'), slugify('Kukke, Karnataka').split('-')[0]);
  assert.equal(matchDestination('Kukke, Karnataka'), undefined);
  assert.equal(tripPlaceName({ place_key: 'rome', destination: 'Rome, Florence, Venice' }), 'Rome, Florence, Venice');
  assert.equal(tripPlaceName({ place_key: 'manali', destination: 'Manali, Himachal' }), 'Manali');
  assert.equal(tripPlaceName({ place_key: 'granada-nicaragua', destination: 'Granada, Nicaragua' }), 'Granada');
  assert.equal(tripPlaceName({ place_key: 'ziro-valley', destination: 'Ziro Valley Trip' }), 'Ziro Valley');
  // Saved while Wayfare knew only the guides: Ubud was Bali then.
  assert.equal(tripPlaceName({ place_key: 'bali', destination: 'Ubud' }), 'Ubud');
  assert.equal(tripPlaceName({ place_key: 'somewhere-else', destination: ' Somewhere else ' }), 'Somewhere else');
  assert.equal(tripPlaceName({ place_key: null, destination: null }), null);
});

test('the guides are still found by the places inside them', () => {
  assert.equal(searchDestinations({ query: 'ubud' })[0].key, 'bali');
  assert.equal(searchDestinations({ query: 'alleppey' })[0].key, 'kerala-backwaters');
});

test('the whole list is quick to read and to search', () => {
  const start = performance.now();
  for (const q of ['p', 'pa', 'par', 'pari', 'paris', 'new york', 'thai', 'beach', 'kash']) searchPlaces(q);
  assert.ok(performance.now() - start < 400);
});
