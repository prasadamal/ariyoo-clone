import assert from 'node:assert/strict';
import test from 'node:test';
import { atMost } from '../atMost';

const after = <T>(ms: number, value: T) => new Promise<T>(resolve => setTimeout(() => resolve(value), ms));

test('what comes in time is handed on', async () => {
  assert.equal(await atMost(1000, after(5, 'a still frame')), 'a still frame');
});

test('what takes too long is not waited for, and goes on by itself', async () => {
  let done = false;
  const work = after(60, 'late').then(v => {
    done = true;
    return v;
  });
  const start = Date.now();
  assert.equal(await atMost(10, work), null);
  assert.ok(Date.now() - start < 55);
  assert.equal(done, false);
  await work;
  assert.equal(done, true);
});

test('a failure, in time or late, is never thrown', async () => {
  assert.equal(await atMost(1000, Promise.reject(new Error('no frame'))), null);
  const late = after(20, 0).then(() => Promise.reject(new Error('no frame')));
  assert.equal(await atMost(1, late), null);
  await late.catch(() => undefined);
});
