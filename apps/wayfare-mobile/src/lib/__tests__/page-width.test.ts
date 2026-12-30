import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/** The rule itself, read from the source: the module needs react-native, which has no place in these tests. */
const source = readFileSync(join(__dirname, '../pageWidth.ts'), 'utf8');
const number = (name: string) => Number(new RegExp(`const ${name} = (\\d+);`).exec(source)?.[1]);

test('the column of a wide window is as wide as the page draws it', () => {
  const page = readFileSync(join(__dirname, '../../../public/index.html'), 'utf8');
  const [, from, width] = /@media \(min-width: (\d+)px\) \{[\s\S]*?body \{[^}]*max-width: (\d+)px/.exec(page) ?? [];
  assert.deepEqual([number('WIDE_WINDOW'), number('COLUMN')], [Number(from), Number(width)]);
});
