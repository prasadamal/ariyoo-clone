import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockAt, canMovePhoto, diaryBlocks, insertPhotos, movePhoto, photoIds, removePhotoLine, replaceBlockText, toPageSelection } from '../../features/diary/diaryBlocks';
import { photoLine, stripRich } from '../richText';

const P = (id: string) => photoLine(id);

test('a page splits into text and the photos where they were added', () => {
  assert.deepEqual(diaryBlocks(''), [{ kind: 'text', text: '', start: 0, lead: '' }]);
  const body = `Morning\nTea\n${P('a')}\nEvening`;
  const blocks = diaryBlocks(body);
  assert.deepEqual(blocks.map(b => b.kind), ['text', 'photo', 'text']);
  assert.equal(blocks[0].kind === 'text' && blocks[0].text, 'Morning\nTea');
  assert.equal(blocks[2].kind === 'text' && body.slice(blocks[2].start), 'Evening');
  // A page ending in a photo gets a box under it.
  const end = diaryBlocks(`Hi\n${P('a')}`);
  assert.deepEqual(end[end.length - 1], { kind: 'text', text: '', start: `Hi\n${P('a')}`.length, lead: '\n' });
});

test('typing in one block changes only that part of the page', () => {
  const body = `Morning\n${P('a')}\nEvening`;
  const [first, , last] = diaryBlocks(body) as Extract<ReturnType<typeof diaryBlocks>[number], { kind: 'text' }>[];
  assert.equal(replaceBlockText(body, first, 'Early morning'), `Early morning\n${P('a')}\nEvening`);
  assert.equal(replaceBlockText(body, last, 'Night'), `Morning\n${P('a')}\nNight`);
  const ended = `Hi\n${P('a')}`;
  const box = diaryBlocks(ended)[2] as Extract<ReturnType<typeof diaryBlocks>[number], { kind: 'text' }>;
  assert.equal(replaceBlockText(ended, box, 'More'), `Hi\n${P('a')}\nMore`);
  assert.equal(replaceBlockText(ended, box, ''), ended);
});

test('cursors map between a block and the page', () => {
  const body = `Morning\n${P('a')}\nEvening`;
  const blocks = diaryBlocks(body);
  const last = blocks[2] as Extract<(typeof blocks)[number], { kind: 'text' }>;
  const page = toPageSelection(last, { start: 3, end: 3 });
  assert.equal(body.slice(page.start), 'ning');
  assert.deepEqual(blockAt(blocks, page.start), { index: 2, selection: { start: 3, end: 3 } });
  assert.deepEqual(blockAt(blocks, 2), { index: 0, selection: { start: 2, end: 2 } });
  const ended = `Hi\n${P('a')}`;
  assert.deepEqual(blockAt(diaryBlocks(ended), ended.length), { index: 2, selection: { start: 0, end: 0 } });
});

test('a photo goes on the line after the cursor, and writing carries on under it', () => {
  const body = 'First line\nSecond line\nThird';
  const mid = insertPhotos(body, 3, ['a']);
  assert.equal(mid.text, `First line\n${P('a')}\nSecond line\nThird`);
  assert.equal(mid.text.slice(mid.cursor), 'Second line\nThird');
  const end = insertPhotos(body, body.length, ['a', 'b']);
  assert.equal(end.text, `${body}\n${P('a')}\n${P('b')}\n`);
  assert.equal(end.cursor, end.text.length);
  // On a blank line (or a blank page) the photo takes that line.
  assert.deepEqual(insertPhotos('', 0, ['a']), { text: `${P('a')}\n`, cursor: P('a').length + 1 });
  const blank = insertPhotos('Hi\n\nBye', 3, ['a']);
  assert.equal(blank.text, `Hi\n${P('a')}\n\nBye`);
  assert.equal(blank.text.slice(blank.cursor), '\nBye');
  assert.deepEqual(insertPhotos('Hi', 1, []), { text: 'Hi', cursor: 1 });
});

test('photos move a line at a time and can be taken out', () => {
  const body = `One\n${P('a')}\nTwo\n`;
  assert.equal(movePhoto(body, 'a', -1), `${P('a')}\nOne\nTwo\n`);
  assert.equal(movePhoto(body, 'a', 1), `One\nTwo\n${P('a')}\n`);
  assert.equal(canMovePhoto(`One\nTwo\n${P('a')}\n`, 'a', 1), false, 'never under the last blank line');
  assert.equal(canMovePhoto(`${P('a')}\nOne`, 'a', -1), false);
  assert.equal(canMovePhoto(body, 'missing', 1), false);
  assert.equal(removePhotoLine(body, 'a'), 'One\nTwo\n');
  assert.deepEqual(photoIds(`${P('a')}\nx\n${P('b')}`), ['a', 'b']);
});

test('photo lines never show outside the diary', () => {
  assert.equal(stripRich(`**Hi**\n${P('a')}\nthere`), 'Hi\nthere');
  assert.equal(stripRich('[[photo:not a photo line]]'), '[[photo:not a photo line]]');
});
