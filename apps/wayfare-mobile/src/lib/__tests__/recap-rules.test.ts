import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { recapCaption, recapFacts } from '../recapRules';

test('the recap shows days, moments and photos, the distance only when there is one, and never money', () => {
  const facts = recapFacts({ days: 2, moments: 5, photos: 3, km: null });
  assert.deepEqual(facts.map(f => f.label), ['days', 'moments', 'photos']);
  assert.deepEqual(recapFacts({ days: 1, moments: 1, photos: 1, km: '108 km' }).map(f => `${f.value} ${f.label}`), ['1 day', '1 moment', '1 photo', '108 km travelled']);
  assert.deepEqual(recapFacts({ days: 9, moments: 40, photos: 120, km: '1,240 km' }).at(-1), { value: '1,240', label: 'km travelled' });
  assert.deepEqual(recapFacts({ days: 1, moments: 1, photos: 0, km: '640 m' }).at(-1), { value: '640', label: 'm travelled' });
  const src = fs.readFileSync(path.join(__dirname, '../../../app/trip/recap/[id].tsx'), 'utf8');
  assert.doesNotMatch(src, /spent|formatMoney|splitSpend/);
});

test('the caption carries the trip link when it is included', () => {
  assert.equal(recapCaption('Munnar', 'https://ariyoo.app/wayfare/story/?s=abc'), 'Munnar: the full journey, day by day\nhttps://ariyoo.app/wayfare/story/?s=abc');
  assert.equal(recapCaption('Munnar', null), 'Munnar, journaled on Wayfare');
});

test('the recap picture is story-shaped (9:16) and saved at 1080 × 1920', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../../app/trip/recap/[id].tsx'), 'utf8');
  assert.match(src, /height: \(W \* 16\) \/ 9/);
  assert.match(src, /width: 1080, height: 1920/);
});

test('the words on a shared picture keep their size, whatever text size the phone is set to', () => {
  const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
  const recap = read('app/trip/recap/[id].tsx');
  const story = recap.slice(recap.indexOf('<View ref={frame}'), recap.indexOf('{canLink ? ('));
  for (const [name, card] of [['the story picture', story], ['the link card', read('src/ui/StoryCard.tsx')]]) {
    assert.match(card, /<PictureText /, name);
    assert.doesNotMatch(card, /<Text\b/, name);
  }
  assert.match(read('src/ui/PictureText.tsx'), /<Text allowFontScaling=\{false\}/);
});
