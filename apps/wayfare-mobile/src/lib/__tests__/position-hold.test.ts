/**
 * Android 16 counts how long Wayfare holds on to each position while the app is off the screen, and hands over no more
 * once the day's time is used up. The pure rule first, then the app's own location task on a stand-in phone.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { withJournalLock } from '../journalGate';
import { createPositionHold, DAILY_HOLD_MS, HOLD_MS } from '../positionHold';
import { account, phone, route, stored, timeUntil, type Connection } from './standInPhone';

const HOUR = 3600_000;
const never = () => new Promise(() => undefined);

function holding(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const hold = createPositionHold();
  /** How long it waits for this work. */
  return (work: Promise<unknown>) => timeUntil(t, hold(work));
}

test('work that is soon done is waited for, slow work is not', async t => {
  const waited = holding(t);
  assert.equal(await waited(new Promise(resolve => setTimeout(resolve, 600))), 600);
  assert.equal(await waited(never()), HOLD_MS);
});

test('a day of slow work is held for five minutes and no more; a day later there are five again', async t => {
  const waited = holding(t);
  let held = 0;
  const day = Date.now() + 24 * HOUR;
  while (Date.now() < day - 60_000) { held += await waited(never()); t.mock.timers.tick(60_000); }
  assert.equal(held, DAILY_HOLD_MS);
  t.mock.timers.tick(60_000);
  assert.equal(await waited(never()), HOLD_MS);
});

test('the phone\'s clock set back does not take the next day\'s time away', async t => {
  const waited = holding(t);
  for (let held = 0; held < DAILY_HOLD_MS; ) held += await waited(never());
  assert.equal(await waited(never()), 0);
  t.mock.timers.setTime(Date.now() - 5 * HOUR);
  assert.equal(await waited(never()), HOLD_MS);
});

const silent: Connection = (_url, init) => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('given up'))));
/** A walk with a route and a live link, the phone in a pocket. */
function walk(t: TestContext, android: number, connection: Connection, second = connection) {
  const app = phone(t, connection, account(80_000), second, android);
  stored.set('wayfare_tracking_trip_v1', 'trip');
  stored.set('wayfare_live_share_v1', JSON.stringify({ id: 'link', label: null, expiresAt: new Date(Date.now() + 72 * HOUR).toISOString() }));
  let step = 0;
  return { ...app, next: () => app.handOver({ latitude: 9.93 + step++ / 5000, longitude: 76.26, accuracy: 5 }) };
}

test('Android 16, an afternoon without signal: every position is on the route, and Wayfare held them for minutes, not hours', async t => {
  const { next, asleep } = walk(t, 36, silent);
  let held = 0;
  for (let i = 1; i <= 6 * 240; i++) {
    held += await next();
    assert.ok(held <= DAILY_HOLD_MS, `held for ${held / 60_000} minutes after ${i} positions`);
    assert.equal(route.length, i);
    await asleep(15_000);
  }
});

test('Android 16, a photo going up over a slow connection: positions do not wait for it, and are on the route after it', async t => {
  const { next, asleep } = walk(t, 36, silent);
  let arrived = () => {};
  const photo = withJournalLock(() => new Promise<void>(resolve => { arrived = resolve; }));
  t.after(() => arrived()); // also when this fails: the other tests need the journal
  assert.equal(await next(), HOLD_MS);
  assert.equal(await next(), HOLD_MS);
  assert.equal(route.length, 0);
  arrived();
  await photo;
  await asleep(0);
  assert.equal(route.length, 2);
  assert.ok(route[0].recorded_at < route[1].recorded_at);
});

test('up to Android 15 that time is not counted: there a position is held until the link has it, as before', async t => {
  const { next } = walk(t, 35, silent);
  assert.equal(await next(), 20_000);
});

test('in a pocket the timers stand still: the third position sees by the clock that the connection is dead, and gets through', async t => {
  const sent: unknown[] = [];
  const { next, asleep } = walk(t, 36, silent, async (_url, init) => {
    sent.push(JSON.parse(String(init.body)).latitude);
    return Response.json([{ id: 'link', expires_at: new Date(Date.now() + HOUR).toISOString() }]);
  });
  await next(); await asleep(15_000);
  await next(); await asleep(15_000);
  assert.deepEqual(sent, []);
  await next();
  assert.deepEqual(sent, [9.93 + 2 / 5000]);
  assert.equal(route.length, 3);
});
