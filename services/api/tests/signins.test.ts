import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { io as connect, type Socket } from 'socket.io-client';
import { createServer } from '../src/app.js';
import { config } from '../src/config.js';
import { signToken } from '../src/middleware/auth.js';
import { prisma } from '../src/prisma.js';

const KEY = 'isolated-test-admin-key-0001';

test('a new password, a suspension and a deletion end the sign-ins they should', async () => {
  const users = new Map([1, 2, 3].map(id => [id, { id, email: `m${id}@example.com`, fullName: `M${id}`, passwordHash: bcrypt.hashSync('old password 123', 4), suspendedAt: null as Date | null }]));
  prisma.user.findUnique = (async ({ where }: any) => users.get(where.id) ?? null) as any;
  prisma.user.update = (async ({ where, data }: any) => Object.assign(users.get(where.id)!, data)) as any;
  prisma.user.updateMany = (async ({ where, data }: any) => (users.has(where.id) ? (Object.assign(users.get(where.id)!, data), { count: 1 }) : { count: 0 })) as any;
  prisma.pushToken.deleteMany = (async () => ({ count: 0 })) as any;
  prisma.session.findMany = (async () => []) as any;
  prisma.$transaction = (async () => { users.delete(3); return Array(8).fill({ count: 0 }); }) as any;
  for (const model of [prisma.savedMessage, prisma.message, prisma.session, prisma.block, prisma.report, prisma.upload] as any[]) model.deleteMany = async () => ({ count: 0 });
  prisma.user.delete = (async () => null) as any;
  config.adminApiKey = KEY;

  const { server, io } = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = (method: string, path: string, token: string | null, body?: unknown, admin = false) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(admin ? { 'x-admin-key': KEY } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sockets: Socket[] = [];
  const open = async (token: string) => {
    const socket = connect(base, { auth: { token }, reconnection: false }); sockets.push(socket);
    await new Promise<void>((resolve, reject) => { socket.on('connect', resolve); socket.on('connect_error', reject); });
    return socket;
  };
  const ended = (socket: Socket) => new Promise<boolean>(resolve => {
    if (socket.disconnected) return resolve(true);
    socket.on('disconnect', () => resolve(true));
    setTimeout(() => resolve(socket.disconnected), 1500);
  });
  try {
    const phone = signToken(users.get(1)!);
    const stolen = signToken(users.get(1)!);
    const bystander = await open(signToken(users.get(2)!));
    const listening = await open(stolen);

    // A wrong current password says so and ends nothing.
    const wrong = await call('PUT', '/api/user/updatepassword', phone, { oldPassword: 'not this one', newPassword: 'new password 456' });
    assert.equal(wrong.status, 401); assert.equal((await wrong.json()).code, 'WRONG_PASSWORD');
    assert.equal((await call('GET', '/api/user/me', stolen)).status, 200);

    const changed = await call('PUT', '/api/user/updatepassword', phone, { oldPassword: 'old password 123', newPassword: 'new password 456' });
    assert.equal(changed.status, 200);
    const next = (await changed.json()).token;
    assert.equal((await call('GET', '/api/user/me', next)).status, 200);
    assert.equal((await call('GET', '/api/user/me', stolen)).status, 401);
    assert.equal(await ended(listening), true);
    await assert.rejects(open(stolen));

    // Suspended and deleted members stop receiving messages at once.
    const two = await open(next);
    assert.equal((await call('POST', '/admin/users/1/suspend', null, { suspended: true }, true)).status, 200);
    assert.equal(await ended(two), true);
    const three = await open(signToken(users.get(3)!));
    assert.equal((await call('DELETE', '/admin/users/3', null, undefined, true)).status, 200);
    assert.equal(await ended(three), true);
    assert.equal(bystander.connected, true);
  } finally {
    config.adminApiKey = '';
    sockets.forEach(socket => socket.disconnect());
    await new Promise<void>(resolve => io.close(() => resolve()));
  }
});

test('a moderator can open a photo only when its sender was reported in that conversation', async () => {
  const name = '0f0e0d0c-aaaa-4bbb-8ccc-1234567890ab.jpg';
  let reported = false;
  prisma.message.findFirst = (async ({ where }: any) => (where.imageUrl === `/uploads/${name}` ? { sessionId: 5, senderId: 2 } : null)) as any;
  prisma.report.findFirst = (async ({ where }: any) => (reported && where.sessionId === 5 && where.reportedId === 2 ? { id: 1 } : null)) as any;
  prisma.upload.findUnique = (async () => ({ name, contentType: 'image/jpeg', data: Buffer.from([255, 216, 255]) })) as any;
  config.adminApiKey = KEY;
  const { server, io } = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const get = (path: string, key = KEY) => fetch(base + path, { headers: { 'x-admin-key': key } });
  try {
    assert.equal((await get(`/admin/photos/${name}`)).status, 404);
    reported = true;
    const photo = await get(`/admin/photos/${name}`);
    assert.equal(photo.status, 200); assert.equal(photo.headers.get('content-type'), 'image/jpeg');
    assert.equal((await photo.arrayBuffer()).byteLength, 3);
    assert.equal((await get(`/admin/photos/${name}`, 'wrong')).status, 401);
    assert.equal((await get('/admin/photos/..%2Fsecret')).status, 404);
  } finally {
    config.adminApiKey = '';
    await new Promise<void>(resolve => io.close(() => resolve()));
  }
});
