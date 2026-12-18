import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipTime, nextSpeed, transcriptsFor, waveBars } from '../voiceNoteRules';

test('clip times read like a phone clock', () => {
  assert.equal(clipTime(7.4), '0:07');
  assert.equal(clipTime(102), '1:42');
  assert.equal(clipTime(NaN), '0:00');
  assert.equal(clipTime(-3), '0:00');
});

test('the speed chip steps 1× → 1.5× → 2× → 1×', () => {
  assert.equal(nextSpeed(1), 1.5);
  assert.equal(nextSpeed(1.5), 2);
  assert.equal(nextSpeed(2), 1);
  assert.equal(nextSpeed(0.7), 1);
});

test('the drawn waveform is the same for the same clip and stays in range', () => {
  const a = waveBars('clip-1');
  assert.deepEqual(a, waveBars('clip-1'));
  assert.notDeepEqual(a, waveBars('clip-2'));
  assert.equal(a.length, 28);
  assert.ok(a.every(h => h >= 0.25 && h <= 1));
});

test('each clip gets its own words when they can be matched, else they show together', () => {
  assert.deepEqual(transcriptsFor(1, ['Hello', 'there']), { perClip: ['Hello there'], extra: [] });
  assert.deepEqual(transcriptsFor(1, []), { perClip: [null], extra: [] });
  assert.deepEqual(transcriptsFor(2, ['A', 'B']), { perClip: ['A', 'B'], extra: [] });
  assert.deepEqual(transcriptsFor(3, ['A']), { perClip: [null, null, null], extra: ['A'] });
  assert.deepEqual(transcriptsFor(0, ['A']), { perClip: [], extra: ['A'] });
});
