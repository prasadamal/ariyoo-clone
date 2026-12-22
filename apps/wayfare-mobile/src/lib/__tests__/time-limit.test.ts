import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { within, withTimeLimit } from '../timeLimit';
import { userMessage } from '../userMessage';

let server: Server;
let base = '';
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/ok') res.end('fine');
    else if (req.url === '/half') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.write('the first half');
    }
    // anything else: never answered
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

test('an answer comes through untouched', async () => {
  const res = await withTimeLimit(fetch, 1000)(`${base}/ok`);
  assert.equal(await res.text(), 'fine');
});

test('a server that never answers is given up on, with a message people can read', async () => {
  const started = Date.now();
  await assert.rejects(withTimeLimit(fetch, 80)(`${base}/never`), (e: Error) => {
    // The Supabase client repeats other failures three more times; not this one.
    assert.equal(e.name, 'AbortError');
    assert.match(userMessage(e, 'x'), /Couldn't reach Wayfare/);
    return true;
  });
  assert.ok(Date.now() - started < 1000);
});

test('an answer that stops halfway is given up on too', async () => {
  const res = await withTimeLimit(fetch, 80)(`${base}/half`);
  await assert.rejects(res.text());
});

test('a caller can still cancel its own request', async () => {
  const caller = new AbortController();
  const waiting = withTimeLimit(fetch, 60_000)(`${base}/never`, { signal: caller.signal });
  caller.abort();
  await assert.rejects(waiting, (e: Error) => e.message !== 'request timeout');
});

test('waiting for a position ends with nothing, not for ever; failures pass through', async () => {
  assert.equal(await within(new Promise(() => undefined), 20), null);
  assert.equal(await within(Promise.resolve(7), 20), 7);
  await assert.rejects(within(Promise.reject(new Error('no permission')), 20), /no permission/);
});
