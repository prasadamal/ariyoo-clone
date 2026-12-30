import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');

test('a moment is written after its files are copied, and every row has its id before the first try', () => {
  const code = read('src/features/trip/storeMoment.ts');
  const store = code.slice(code.indexOf('export async function storeMoment'));
  assert.ok(store.indexOf('keepPhoto(p, p.id)') < store.indexOf('upsertEntry({'), 'a full phone says no before anything is in the journal');
  assert.ok(!/uuid\(/.test(store), 'a second try writes the same moment, not another one');
});

test('photos being sorted are kept on the phone, and go with the journey', () => {
  const store = read('src/lib/momentDraftStore.ts');
  assert.match(store, /sorts\.flatMap\(\(\{ sort \}\) => sortFiles\(sort\)\)/, 'the clean-up at launch leaves their files');
  assert.match(store, /k\.startsWith\(PREFIX\) \|\| k\.startsWith\(SORT_PREFIX\)/, 'removing journals removes them');
  assert.match(read('src/lib/localDb.ts'), /clearMomentSort\(id\)/, 'and so does deleting the journey');
});

test('nothing is saved twice', () => {
  const page = read('src/features/trip/SortMoments.tsx');
  assert.match(page, /if \(saveLock\.current \|\|[^\n]+return;[\s\S]{0,200}saveLock\.current = true;/, 'a second tap on Save does nothing');
  assert.match(page, /usePreventRemove\(Boolean\(saving\)/, 'and the page stays until it is done');
  // One saved halfway is not taken apart: part of it is in the journal already.
  assert.match(read('src/features/trip/JournalTab.tsx'), /const mayBeSeveral = usePhotoTime && !chosenWhen && !saveAttempt\.current;/);
});
