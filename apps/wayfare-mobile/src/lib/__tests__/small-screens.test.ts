/**
 * Small phones, large letters and an open keyboard: rules for the pages, read from their source. Each of them was broken
 * somewhere until 27 December 2026, and none of it shows on a wide phone with normal text and the keyboard put away.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = path.resolve(__dirname, '../../..');
function pages(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(f => {
    const name = `${dir}/${f.name}`;
    return f.isDirectory() ? (f.name === '__tests__' ? [] : pages(name)) : f.name.endsWith('.tsx') ? [name] : [];
  });
}
const source = new Map([...pages('src'), ...pages('app')].map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));

test('the pages are found', () => assert.ok(source.size > 100, `${source.size} files`));

test('no button cuts its own words: it may grow with them', () => {
  const fixed = [...source].filter(([, s]) => /contentStyle=\{\{[^}]*(?<![a-zA-Z])height:/.test(s)).map(([f]) => f);
  assert.deepEqual(fixed, []);
});

test('one tap on a chip, a day or a page is enough while the keyboard is open', () => {
  // Without "handled", React Native spends the first tap inside a sideways row on closing the keyboard.
  const spent = [...source].flatMap(([f, s]) =>
    [...s.matchAll(/<ScrollView\b[^>]*?\bhorizontal\b(?:=>|[^>])*>/g)].filter(m => !m[0].includes('keyboardShouldPersistTaps="handled"')).map(() => f),
  );
  assert.deepEqual(spent.sort(), [
    'app/(tabs)/discover.tsx', // no text box on this part of the page, nor on the next two
    'app/place/[key].tsx',
    'app/place/[key].tsx',
    'app/shared.tsx', // the shared photos: nothing to tap
    'src/components/MomentPhotos.tsx', // a photo opens over the whole screen: the keyboard goes first
    'src/features/connect/BoardSection.tsx',
  ]);
});

test('a text box in a row that wraps has a plain box around it', () => {
  // By itself it grows as high as all the lines together and pushes the later ones out of their place, on phones only.
  const bare: string[] = [];
  for (const [f, s] of source) {
    const lines = s.split('\n');
    lines.forEach((line, i) => {
      if (!/<View\b.*flexWrap: 'wrap'/.test(line)) return;
      const indent = line.search(/\S/);
      for (let j = i + 1; j < lines.length && !lines[j].startsWith(`${' '.repeat(indent)}</View>`); j++) {
        if (lines[j].search(/\S/) === indent + 2 && /<\w*TextInput\b/.test(lines[j])) bare.push(`${f}:${j + 1}`);
      }
    });
  }
  assert.deepEqual(bare, []);
});

test('names in narrow columns stop growing before they break in the middle of the word', () => {
  const limits = (file: string) => [...source.get(file)!.matchAll(/maxFontSizeMultiplier=\{([\d.]+)\}/g)].map(m => Number(m[1]));
  assert.deepEqual(limits('src/features/trip/RouteTab.tsx'), [1.5]); // Distance, Climbed, High point
  assert.deepEqual(limits('src/features/trip/MomentComposer.tsx'), [1.4, 1.3]); // attachments; Photo, Voice, Place…
  assert.deepEqual(limits('src/features/trip/TripForm.tsx'), [1.15]); // the title, written as a heading
});
