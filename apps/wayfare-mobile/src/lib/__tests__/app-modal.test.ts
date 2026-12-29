import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(__dirname, '../../..');
function* screens(dir: string): Generator<string> {
  for (const f of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (f.isDirectory()) yield* screens(`${dir}/${f.name}`);
    else if (f.name.endsWith('.tsx')) yield `${dir}/${f.name}`;
  }
}

test('every window that lies above the app lock closes with it: only AppModal uses the phone\'s own', () => {
  const own: string[] = [];
  for (const file of [...screens('app'), ...screens('src')]) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const fromPhone = [...text.matchAll(/import \{([^}]*)\} from 'react-native';/g)].some(m => /\bModal\b/.test(m[1]));
    if (fromPhone) own.push(file);
    // The calendar for a journey's dates brings its own window.
    if (/<DatePickerModal/.test(text)) assert.equal(text.match(/<DatePickerModal/g)!.length, text.match(/visible=\{open && !covered\}/g)?.length, file);
  }
  assert.deepEqual(own, ['src/ui/AppModal.tsx']);
});
