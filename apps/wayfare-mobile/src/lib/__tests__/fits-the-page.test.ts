import assert from 'node:assert/strict';
import test from 'node:test';
import { menuLeft } from '../../ui/menuPlace';
import { reachOf } from '../../web/reach';
import { sizeForWords } from '../fitWords';

test('a menu opens at its button and stays on the page', () => {
  assert.equal(menuLeft({ left: 20, right: 60 }, 128, 480), 20);
  assert.equal(menuLeft({ left: 430, right: 470 }, 200, 480), 270, 'at the right edge it ends where its button ends');
  assert.equal(menuLeft({ left: 300, right: 340 }, 400, 480), 8, 'wider than what is left of the button: from the edge');
  assert.equal(menuLeft({ left: 460, right: 500 }, 100, 480), 372, 'a button half off the page');
});

test('a button can be hit beside it, as far as it says', () => {
  assert.deepEqual(reachOf(8), { top: -8, bottom: -8, left: -8, right: -8 });
  assert.deepEqual(reachOf({ top: 4, left: 10 }), { top: -4, bottom: 0, left: -10, right: 0 });
  for (const none of [undefined, null, 0, {}]) assert.equal(reachOf(none), null);
});

test('a heading’s longest word stays in one piece', () => {
  assert.equal(sizeForWords('Asha’s', 34, 244), 34);
  const long = sizeForWords('Annapoorneshwari’s', 34, 244);
  assert.ok(long < 34 && 18 * 0.62 * long <= 244);
  assert.ok(sizeForWords('Annapoorneshwari’s', 34, 244, { fontScale: 1.3 }) < long, 'with large text, smaller still');
  assert.equal(sizeForWords('x'.repeat(200), 34, 244), 16, 'but never too small to read');
  assert.equal(sizeForWords('', 34, 244), 34);
});
