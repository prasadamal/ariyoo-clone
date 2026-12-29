/** How long a message at the bottom of the screen stays. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readingTime } from '../readingTime';

test('a message stays long enough to read it: a short one as before, a long one longer', () => {
  assert.equal(readingTime('Moment saved', false), 3500);
  assert.equal(readingTime('Moment deleted', true), 7000);
  const stopped = 'Route recording stopped: Wayfare couldn’t use your exact location. Start it again from the journey.';
  // 16 words: seven seconds at the pace of somebody reading a second language (140 words a minute).
  assert.ok(readingTime(stopped, false) >= 7000, `${readingTime(stopped, false)}`);
  assert.ok(readingTime(stopped, false) < 10000);
});

test('the bar at the bottom of the screen uses it', () => {
  const bar = fs.readFileSync(path.resolve(__dirname, '../../context/ToastContext.tsx'), 'utf8');
  assert.match(bar, /duration=\{readingTime\(current\.message, Boolean\(current\.action\)\)\}/);
});
