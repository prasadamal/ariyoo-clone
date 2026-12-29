/** Heights above the sea (src/lib/seaLevel.ts): Android counts them from a globe that lies almost 100 m higher in South India. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { heightAboveSea, seaAboveGlobeM } from '../seaLevel';

/** Where the sea lies, from the full EGM96 model, which has a number for every quarter of a degree. */
const FULL_MODEL: [place: string, latitude: number, longitude: number, metres: number][] = [
  ['Thiruvananthapuram', 8.52, 76.94, -97.0], ['Kochi', 9.93, 76.27, -95.2], ['Munnar', 10.09, 77.06, -94.8], ['Bengaluru', 12.97, 77.59, -86.4],
  ['Chennai', 13.08, 80.27, -92.2], ['Goa', 15.49, 73.83, -82.3], ['Mumbai', 19.08, 72.88, -68.5], ['Kolkata', 22.57, 88.36, -56.9],
  ['Delhi', 28.61, 77.21, -52.6], ['Leh', 34.15, 77.58, -23.6], ['Dubai', 25.2, 55.27, -33.7], ['London', 51.5, -0.12, 46.0],
  ['New York', 40.7, -74.0, -32.8], ['Quito', -0.18, -78.47, 25.6], ['Singapore', 1.35, 103.82, 7.6], ['Auckland', -36.85, 174.76, 33.7],
];

test('the small table says where the sea lies, like the full model, within 3 m', () => {
  for (const [place, latitude, longitude, metres] of FULL_MODEL) {
    const ours = seaAboveGlobeM(latitude, longitude);
    assert.ok(Math.abs(ours - metres) <= 3, `${place}: ${ours.toFixed(1)}, the full model says ${metres}`);
  }
});

test('a beach in Kochi lies at the sea on every phone', () => {
  const beach = { latitude: 9.96, longitude: 76.24 };
  assert.equal(Math.round(heightAboveSea({ ...beach, altitude: -93 }, 'android')!), 1);
  assert.equal(heightAboveSea({ ...beach, altitude: 1 }, 'ios'), 1);
});

test('a position without a height has none; Android then says exactly 0', () => {
  const here = { latitude: 9.96, longitude: 76.24 };
  assert.equal(heightAboveSea({ ...here, altitude: 0 }, 'android'), null);
  assert.equal(heightAboveSea({ ...here, altitude: 0 }, 'ios'), 0);
  for (const os of ['android', 'ios']) for (const altitude of [null, NaN]) assert.equal(heightAboveSea({ ...here, altitude }, os), null);
});

test('the table covers the whole world without a gap: a kilometre further on, the sea lies less than half a metre elsewhere', () => {
  for (let latitude = -90; latitude <= 90; latitude += 0.5) {
    for (let longitude = -180; longitude <= 180; longitude += 0.5) {
      const here = seaAboveGlobeM(latitude, longitude);
      assert.ok(here >= -107 && here <= 84, `${latitude}, ${longitude}: ${here}`);
      for (const [north, east] of [[0.01, 0], [0, 0.01]]) {
        const there = seaAboveGlobeM(latitude + north, longitude + east);
        assert.ok(Math.abs(there - here) < 0.5, `${latitude}, ${longitude}: from ${here} to ${there}`);
      }
    }
  }
});

test('every height the app takes from the phone is one above the sea', () => {
  const root = path.resolve(__dirname, '../../..');
  const files = ['app', 'src'].flatMap(dir => fs.readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' }).map(f => path.join(dir, f)));
  const readers = files.filter(f => /\.tsx?$/.test(f) && !f.includes('__tests__')).filter(f => {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    return text.includes('expo-location') && /altitude/i.test(text.replace(/ALTITUDE_GUIDE/g, ''));
  });
  assert.deepEqual(readers.sort(), ['app/safety.tsx', 'src/features/trip/JournalTab.tsx', 'src/lib/herePlace.ts', 'src/lib/locationTask.ts', 'src/web/location.ts']);
  for (const f of readers) assert.match(fs.readFileSync(path.join(root, f), 'utf8'), /heightAboveSea\(/, f);
});
