import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { createServer, rateLimitKey } from '../src/app.js';
import { prisma } from '../src/prisma.js';
import { config } from '../src/config.js';

const request = (headers: Record<string, string>) => ({ headers, ip: '203.0.113.7' }) as any;

test('signed-in requests are counted per account; forged tokens fall back to the address', () => {
  const token = jwt.sign({ userId: 42, email: 'a@example.com' }, config.jwtSecret, { expiresIn: '1h' });
  assert.equal(rateLimitKey(request({ authorization: `Bearer ${token}` })), 'user:42');
  const forged = jwt.sign({ userId: 42, email: 'a@example.com' }, 'not-the-server-secret', { expiresIn: '1h' });
  assert.match(rateLimitKey(request({ authorization: `Bearer ${forged}` })), /^ip:/);
  assert.match(rateLimitKey(request({})), /^ip:/);
});

test('sign-in is limited per address and email, so one guessed account does not block the others', async () => {
  // No account exists: every login is a clean 401 unless the limiter steps in first.
  prisma.user.findUnique = (async () => null) as any;
  const { server, io } = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as any).port}/auth/login`;
  const login = (email: string) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'wrong-password-123' }) }).then(r => r.status);
  try {
    const guessing: number[] = [];
    for (let i = 0; i < 31; i++) guessing.push(await login('victim@example.com'));
    assert.equal(guessing.filter(s => s === 401).length, 30);
    assert.equal(guessing.at(-1), 429);
    // Someone else behind the same address can still sign in.
    assert.equal(await login('neighbour@example.com'), 401);
  } finally {
    await new Promise<void>(resolve => io.close(() => resolve()));
  }
});

test('behind Render and Cloudflare every visitor has their own allowance', async () => {
  // render.yaml sets this on the live server; the newsletter form allows 10 tries per address.
  process.env.TRUST_PROXY = '1';
  const { server, io } = createServer();
  delete process.env.TRUST_PROXY;
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as any).port}/api/newsletter/no-such-thing`;
  const times = async (n: number, forwardedFor: (i: number) => string) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push(await fetch(url, { headers: { 'X-Forwarded-For': forwardedFor(i) } }).then(r => r.status));
    return out;
  };
  try {
    // Thirty people who each ask once, all through the same Cloudflare and Render addresses.
    const crowd = await times(30, i => `49.36.10.${i + 1}, 172.68.10.20, 10.17.3.4`);
    assert.equal(crowd.filter(s => s === 429).length, 0);
    // One person who asks too often is stopped, also when they write another address into the header every time.
    const busy = await times(11, i => `49.36.99.99, 172.68.10.${i}, 10.17.3.${i}`);
    assert.deepEqual(busy.map(s => s === 429), [...Array(10).fill(false), true]);
    const faking = await times(11, i => `203.0.113.${i}, 49.36.98.98, 172.68.10.20, 10.17.3.4`);
    assert.deepEqual(faking.map(s => s === 429), [...Array(10).fill(false), true]);
  } finally {
    await new Promise<void>(resolve => io.close(() => resolve()));
  }
});
