import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { createServer } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { prisma } from '../src/prisma.js';

test('a moderator can give a member a temporary password that signs them in; nobody else can', async () => {
  // Persistence is isolated: this test never contacts a live database.
  const adminKey = config.adminApiKey;
  config.adminApiKey = 'test-moderator-key-123456';
  const user = { id: 1, email: 'a@example.com', fullName: 'A', userName: null, isSeeker: true, isSolver: false, suspendedAt: null, passwordHash: await bcrypt.hash('the-first-password', 4) };
  prisma.user.findUnique = (async ({ where }: any) => (where.id === 1 || where.email === user.email ? { ...user } : null)) as any;
  prisma.user.updateMany = (async ({ where, data }: any) => (where.id === 1 ? (Object.assign(user, data), { count: 1 }) : { count: 0 })) as any;
  const { server, io } = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const post = (path: string, headers: Record<string, string>, body: unknown = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const login = async (password: string) => (await post('/auth/login', {}, { email: user.email, password })).status;
  const admin = { 'x-admin-key': config.adminApiKey };
  try {
    assert.equal((await post('/admin/users/1/temporary-password', {})).status, 401);
    assert.equal((await post('/admin/users/2/temporary-password', admin)).status, 404);
    assert.equal(await login('the-first-password'), 200);
    const headers = { Authorization: `Bearer ${signToken(user)}` };
    const me = async () => (await fetch(`${base}/api/user/me`, { headers })).status;
    assert.equal(await me(), 200);
    const reset = await post('/admin/users/1/temporary-password', admin);
    assert.equal(reset.headers.get('cache-control'), 'no-store');
    const { temporaryPassword } = (await reset.json()) as any;
    assert.match(temporaryPassword, /^[A-Za-z2-9]{16}$/);
    assert.deepEqual([await login('the-first-password'), await login(temporaryPassword)], [401, 200]);
    assert.equal(await me(), 401);
  } finally {
    config.adminApiKey = adminKey;
    await new Promise<void>(resolve => io.close(() => resolve()));
  }
});
