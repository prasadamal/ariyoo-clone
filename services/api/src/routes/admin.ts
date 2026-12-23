import { Router, Request, Response, NextFunction } from 'express';
import { randomInt, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { config } from '../config.js';
import { endConnections } from '../io.js';
import { deleteAccount } from './user.js';

/**
 * Moderator endpoints (reports queue, suspend, delete). Send the key as `x-admin-key`.
 * The stores expect reports to be acted on within 24 hours; see MODERATION.md.
 */
export const adminRouter = Router();

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!config.adminApiKey) return res.status(503).json({ message: 'Admin API is not configured' });
  const given = Buffer.from(String(req.headers['x-admin-key'] || ''));
  const expected = Buffer.from(config.adminApiKey);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return res.status(401).json({ message: 'Unauthorized' });
  next();
}
adminRouter.use(requireAdmin);

const idSchema = z.coerce.number().int().positive().max(2147483647);

adminRouter.get('/reports', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'open';
  const reports = await prisma.report.findMany({ where: { status }, orderBy: { createdAt: 'asc' }, take: 100 });
  const ids = [...new Set(reports.flatMap(r => [r.reporterId, r.reportedId]))];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, email: true, suspendedAt: true } });
  const byId = new Map(users.map(u => [u.id, u]));
  const out = [];
  for (const r of reports) {
    // The reported person's side of the reported conversation, newest last, so the report can be judged.
    const messages = r.sessionId
      ? await prisma.message.findMany({ where: { sessionId: r.sessionId, senderId: r.reportedId }, orderBy: { createdAt: 'desc' }, take: 20, select: { messageText: true, imageUrl: true, createdAt: true } })
      : [];
    out.push({ ...r, reporter: byId.get(r.reporterId) ?? null, reported: byId.get(r.reportedId) ?? null, messages: messages.reverse() });
  }
  res.json(out);
});

// A photo from a reported conversation, so a report about a photo can be judged. No other photo can be opened here.
adminRouter.get('/photos/:name', async (req, res) => {
  const { name } = req.params;
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(name)) return res.status(404).json({ message: 'Photo not found' });
  const message = await prisma.message.findFirst({ where: { imageUrl: `/uploads/${name}` }, select: { sessionId: true, senderId: true } });
  const report = message && (await prisma.report.findFirst({ where: { sessionId: message.sessionId, reportedId: message.senderId }, select: { id: true } }));
  const upload = report && (await prisma.upload.findUnique({ where: { name } }));
  if (!upload) return res.status(404).json({ message: 'Photo not found' });
  res.set({ 'Cache-Control': 'private, no-store', 'Content-Type': upload.contentType, 'X-Content-Type-Options': 'nosniff' });
  res.send(Buffer.from(upload.data));
});

adminRouter.post('/reports/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = z.object({ status: z.enum(['open', 'resolved', 'dismissed']) }).safeParse(req.body);
  if (!id.success || !body.success) return res.status(400).json({ message: 'Invalid request' });
  const updated = await prisma.report.updateMany({ where: { id: id.data }, data: { status: body.data.status } });
  if (!updated.count) return res.status(404).json({ message: 'Report not found' });
  res.json({ ok: true });
});

adminRouter.post('/users/:id/suspend', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = z.object({ suspended: z.boolean() }).safeParse(req.body);
  if (!id.success || !body.success) return res.status(400).json({ message: 'Invalid request' });
  const updated = await prisma.user.updateMany({ where: { id: id.data }, data: { suspendedAt: body.data.suspended ? new Date() : null } });
  if (!updated.count) return res.status(404).json({ message: 'User not found' });
  if (body.data.suspended) {
    await prisma.pushToken.deleteMany({ where: { userId: id.data } });
    // The next request is refused anyway; an open chat must not keep receiving messages either.
    endConnections(id.data);
  }
  res.json({ ok: true, suspended: body.data.suspended });
});

// No 0/O or 1/l/I: people copy this out of an email.
const LETTERS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * For "forgot my password" emails: a new random password, shown once, to send to the account's own address.
 * The member chooses their own in the app after signing in.
 */
adminRouter.post('/users/:id/temporary-password', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ message: 'Invalid request' });
  const temporaryPassword = Array.from({ length: 16 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  const updated = await prisma.user.updateMany({ where: { id: id.data }, data: { passwordHash: await bcrypt.hash(temporaryPassword, 10) } });
  if (!updated.count) return res.status(404).json({ message: 'User not found' });
  // Every sign-in made with the old password ends.
  endConnections(id.data);
  res.set('Cache-Control', 'no-store').json({ ok: true, temporaryPassword });
});

// For deletion requests that arrive by email (the web deletion page promises this route exists).
adminRouter.delete('/users/:id', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ message: 'Invalid request' });
  const user = await prisma.user.findUnique({ where: { id: id.data }, select: { id: true } });
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json({ ok: true, ...(await deleteAccount(user.id)) });
});

adminRouter.get('/users', async (req, res) => {
  const email = z.string().trim().email().safeParse(req.query.email);
  if (!email.success) return res.status(400).json({ message: 'Pass ?email=' });
  const user = await prisma.user.findUnique({ where: { email: email.data.toLowerCase() }, select: { id: true, email: true, fullName: true, isSolver: true, suspendedAt: true, createdAt: true } });
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json(user);
});
