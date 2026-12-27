import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { REST_MS, SILENT_MS, withSecondLine } from '../secondLine';
import { withTimeLimit } from '../timeLimit';

const MINUTE = 60_000;

type Line = {
  /** Without it every request fails at once. */
  signal: boolean;
  /** New connections are dead as well. */
  unreachable: boolean;
  /** Answers take this long. */
  slow: number;
  /** When requests went out over this line. */
  asked: number[];
  connections: number;
  dies: () => void;
  send: typeof fetch;
};

/**
 * A line as Android keeps it: one connection for all requests, closed once it was idle for five minutes. A dead
 * one swallows what is sent; giving up on the request leaves it open, and counts as using it.
 */
function phoneLine(): Line {
  let open: { dead: boolean; busy: number; idleSince: number } | null = null;
  const line: Line = {
    signal: true,
    unreachable: false,
    slow: 0,
    asked: [],
    connections: 0,
    dies: () => { if (open) open.dead = true; },
    send: ((_url: string, init?: RequestInit) => {
      line.asked.push(Date.now());
      if (!line.signal) return Promise.reject(new TypeError('Network request failed'));
      if (open && !open.busy && Date.now() - open.idleSince >= 5 * MINUTE) open = null;
      if (!open) { open = { dead: line.unreachable, busy: 0, idleSince: Date.now() }; line.connections++; }
      const used = open;
      if (!used.dead) {
        used.idleSince = Date.now();
        const answer = new Response('fine');
        return line.slow ? new Promise(resolve => setTimeout(() => resolve(answer), line.slow)) : Promise.resolve(answer);
      }
      used.busy++;
      return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => {
        used.busy--;
        used.idleSince = Date.now();
        reject(new Error('given up'));
      }));
    }) as typeof fetch,
  };
  return line;
}

function phone(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const [first, second] = [phoneLine(), phoneLine()];
  const send = withTimeLimit(withSecondLine(first.send, second.send, () => Date.now()), 20_000);
  const pass = async (ms: number, until = () => false) => {
    for (let at = 0; at < ms && !until(); at += 500) {
      for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(500);
    }
  };
  /** Asks once and again 15 seconds later, as the app does for a stopped live link. How long until an answer came. */
  const untilAnswered = async (ask = send, most = 30 * MINUTE) => {
    const began = Date.now();
    let answered = 0;
    let asking = false;
    while (!answered && Date.now() - began < most) {
      if (!asking) {
        asking = true;
        void ask('https://server').then(() => { answered = Date.now(); }, () => undefined).finally(() => { asking = false; });
      }
      await pass(15_000, () => answered > 0);
    }
    return answered ? answered - began : null;
  };
  return { first, second, send, pass, untilAnswered };
}

test('while the connection works, everything goes over the first line', async t => {
  const { first, second, send, pass } = phone(t);
  for (let i = 0; i < 20; i++) { assert.equal(await (await send('https://server')).text(), 'fine'); await pass(MINUTE); }
  assert.deepEqual([first.asked.length, first.connections, second.asked.length], [20, 1, 0]);
});

test('without the second line, retries go into the dead connection for as long as they are made', async t => {
  const { first, untilAnswered, send } = phone(t);
  await send('https://server');
  first.dies();
  assert.equal(await untilAnswered(withTimeLimit(first.send, 20_000)), null);
  assert.equal(first.connections, 1);
});

test('a connection that died: the next try gets through over the second line', async t => {
  const { first, second, send, untilAnswered } = phone(t);
  await send('https://server');
  first.dies();
  const took = await untilAnswered();
  assert.ok(took !== null && took <= 40_000, `after ${took} ms`);
  assert.deepEqual([first.asked.length, second.asked.length], [2, 1], 'the silent request is not sent a second time by itself');
});

test('a tap while another request is still waiting on the dead connection goes over the second line', async t => {
  const { first, second, send, pass } = phone(t);
  await send('https://server');
  first.dies();
  void send('https://server').catch(() => undefined);
  await pass(SILENT_MS + 1000);
  assert.equal(await (await send('https://server')).text(), 'fine');
  assert.deepEqual([first.asked.length, second.asked.length], [2, 1]);
});

test('the second line is only a bridge: once the first has rested it is used again, with a new connection', async t => {
  const { first, second, send, untilAnswered, pass } = phone(t);
  await send('https://server');
  first.dies();
  await untilAnswered();
  await pass(5 * MINUTE);
  await send('https://server');
  assert.deepEqual([first.connections, first.asked.length], [1, 2], 'not asked too soon');
  await pass(REST_MS);
  const before = second.asked.length;
  assert.equal(await (await send('https://server')).text(), 'fine');
  assert.deepEqual([first.connections, first.asked.length, second.asked.length], [2, 3, before]);
  await send('https://server');
  assert.equal(second.asked.length, before, 'and it stays with the first');
});

test('after the rest one request tries the first line; the others go through meanwhile', async t => {
  const { first, second, send, untilAnswered, pass } = phone(t);
  await send('https://server');
  first.dies();
  await untilAnswered();
  await pass(REST_MS + MINUTE);
  first.unreachable = true;
  const asked = [first.asked.length, second.asked.length];
  void send('https://server').catch(() => undefined);
  for (let i = 0; i < 3; i++) assert.equal(await (await send('https://server')).text(), 'fine');
  assert.deepEqual([first.asked.length, second.asked.length], [asked[0] + 1, asked[1] + 3]);
  await pass(MINUTE);
  assert.equal(await (await send('https://server')).text(), 'fine');
  assert.equal(first.asked.length, asked[0] + 1, 'and the first rests again');
});

test('the first dies again soon after: the second, used a minute ago, takes over at once', async t => {
  const { first, second, send, untilAnswered, pass } = phone(t);
  await send('https://server');
  first.dies();
  await untilAnswered();
  for (let i = 0; i < 6; i++) { await pass(MINUTE); await send('https://server'); }
  await pass(MINUTE);
  await send('https://server'); // the first line again, on a new connection
  assert.equal(first.connections, 2);
  first.dies();
  const before = second.asked.length;
  const took = await untilAnswered();
  assert.ok(took !== null && took <= 40_000, `after ${took} ms`);
  assert.equal(second.asked.length, before + 1);
});

test('both connections died: the first is left alone until the phone has closed it, and then gets through', async t => {
  const { first, second, send, untilAnswered } = phone(t);
  await send('https://server');
  first.dies();
  await untilAnswered();
  second.dies();
  const asked = first.asked.length;
  const took = await untilAnswered();
  assert.ok(took !== null && took <= REST_MS + 40_000, `after ${took} ms`);
  assert.equal(first.asked.length, asked + 1);
  assert.equal(first.connections, 2);
});

test('a slow answer that comes in the end: the first line is fine', async t => {
  const { first, second, send, pass } = phone(t);
  first.slow = SILENT_MS + 2000;
  let read = '';
  void send('https://server').then(r => r.text()).then(text => { read = text; });
  await pass(SILENT_MS + 1000);
  await send('https://server');
  assert.deepEqual([first.asked.length, second.asked.length], [1, 1], 'nobody waits for it');
  await pass(2000);
  assert.equal(read, 'fine');
  first.slow = 0;
  await send('https://server');
  assert.deepEqual([first.asked.length, second.asked.length], [2, 1]);
});

test('no signal, where requests fail at once, and a request taken back by the app change nothing', async t => {
  const { first, second, send, pass } = phone(t);
  first.signal = false;
  for (let i = 0; i < 40; i++) { await assert.rejects(send('https://server')); await pass(15_000); }
  first.signal = true;
  await send('https://server');
  first.dies();
  const taken = new AbortController();
  const position = send('https://server', { signal: taken.signal });
  taken.abort();
  await assert.rejects(position);
  await pass(MINUTE);
  assert.equal(second.asked.length, 0);
});

test('off the screen, where the timers stand still, the next request sees by the clock that the line was silent', { timeout: 10_000 }, async t => {
  const { first, second, send } = phone(t);
  await send('https://server');
  first.dies();
  const taken = new AbortController();
  const position = send('https://server', { signal: taken.signal });
  t.mock.timers.setTime(Date.now() + SILENT_MS); // no timer goes off
  assert.equal(await (await send('https://server')).text(), 'fine');
  assert.deepEqual([first.asked.length, second.asked.length], [2, 1]);
  taken.abort();
  await assert.rejects(position);
  await send('https://server');
  assert.deepEqual([first.asked.length, second.asked.length], [2, 2], 'also once the silent one was given up');
});

test('given up after the silence, with nothing else asked meanwhile: the next goes over the second line', { timeout: 10_000 }, async t => {
  const { first, second, send } = phone(t);
  await send('https://server');
  first.dies();
  const taken = new AbortController();
  const position = send('https://server', { signal: taken.signal });
  t.mock.timers.setTime(Date.now() + SILENT_MS);
  taken.abort();
  await assert.rejects(position);
  await send('https://server');
  assert.deepEqual([first.asked.length, second.asked.length], [2, 1]);
});
