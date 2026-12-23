import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { io as connect } from 'socket.io-client';
import { config } from '../src/config.js';
import { createServer } from '../src/app.js';
import { prisma } from '../src/prisma.js';
import { signToken } from '../src/middleware/auth.js';

test('a changed password, a suspension and a password reset end open sessions; a typing mistake does not', async () => {
  // Persistence is isolated: this test never contacts a live database.
  const adminKey = config.adminApiKey;
  config.adminApiKey = 'test-moderator-key-123456';
  const user = { id: 1, email: 'a@example.com', fullName: 'A', userName: null, isSeeker: true, isSolver: false, suspendedAt: null as Date | null, passwordHash: await bcrypt.hash('the-first-password', 4) };
  prisma.user.findUnique = (async ({ where }: any) => (where.id === 1 || where.email === user.email ? { ...user } : null)) as any;
  prisma.user.update = (async ({ data }: any) => Object.assign(user, data)) as any;
  prisma.user.updateMany = (async ({ where, data }: any) => (where.id === 1 ? (Object.assign(user, data), { count: 1 }) : { count: 0 })) as any;
  prisma.pushToken.deleteMany = (async () => ({ count: 0 })) as any;
  const { server, io } = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = async (method: string, path: string, headers: Record<string, string>, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: (await res.json()) as any };
  };
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const me = async (token: string) => (await call('GET', '/api/user/me', as(token))).status;
  const sockets: ReturnType<typeof connect>[] = [];
  const open = async (token: string) => {
    const socket = connect(base, { auth: { token }, reconnection: false }); sockets.push(socket);
    await new Promise<void>((resolve, reject) => { socket.on('connect', resolve); socket.on('connect_error', reject); });
    return new Promise<string>((resolve, reject) => {
      const late = setTimeout(() => reject(new Error('The connection stayed open')), 3000);
      socket.on('disconnect', reason => { clearTimeout(late); resolve(reason); });
    });
  };
  try {
    const phone = signToken(user);
    const laptop = signToken(user);

    // 401 tells the app its session ended, so a wrong password must be something else.
    const change = { oldPassword: 'a typing mistake', newPassword: 'the-second-password' };
    assert.deepEqual([(await call('PUT', '/api/user/updatepassword', as(phone), change)).status, await me(phone)], [403, 200]);
    assert.equal((await call('DELETE', '/api/user', as(phone), { password: 'a typing mistake' })).status, 403);

    const laptopClosed = open(laptop);
    await new Promise(resolve => setTimeout(resolve, 200));
    const changed = await call('PUT', '/api/user/updatepassword', as(phone), { ...change, oldPassword: 'the-first-password' });
    assert.equal(changed.status, 200);
    await laptopClosed;
    assert.deepEqual([await me(laptop), await me(changed.json.token)], [401, 200]);

    const admin = { 'x-admin-key': config.adminApiKey };
    const suspendedClosed = open(changed.json.token);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal((await call('POST', '/admin/users/1/suspend', admin, { suspended: true })).status, 200);
    await suspendedClosed;
    assert.equal((await call('POST', '/admin/users/1/suspend', admin, { suspended: false })).status, 200);

    assert.equal((await call('POST', '/admin/users/1/temporary-password', {})).status, 401);
    assert.equal((await call('POST', '/admin/users/2/temporary-password', admin)).status, 404);
    const reset = await call('POST', '/admin/users/1/temporary-password', admin);
    assert.match(reset.json.temporaryPassword, /^[A-Za-z2-9]{16}$/);
    assert.equal(await me(changed.json.token), 401);
    assert.equal((await call('POST', '/auth/login', {}, { email: user.email, password: reset.json.temporaryPassword })).status, 200);
  } finally {
    config.adminApiKey = adminKey;
    sockets.forEach(socket => socket.disconnect());
    await new Promise<void>(resolve => io.close(() => resolve()));
  }
});
