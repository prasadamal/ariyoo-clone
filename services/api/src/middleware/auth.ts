import { createHmac } from 'crypto';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { prisma } from '../prisma.js';

export interface AuthRequest extends Request {
  user?: { userId: number; email: string };
}

export type TokenPayload = { userId: number; email: string; exp: number; pw?: string };

/** Ties a sign-in to the password it was made with, so a new password ends every other sign-in. */
function passwordMark(passwordHash: string): string {
  return createHmac('sha256', config.jwtSecret).update(passwordHash).digest('base64url').slice(0, 16);
}

/** True while the account behind a token exists, is not suspended, and still has the password it signed in with. */
export async function isActiveAccount(token: Pick<TokenPayload, 'userId' | 'pw'>): Promise<boolean> {
  const account = await prisma.user.findUnique({ where: { id: token.userId }, select: { suspendedAt: true, passwordHash: true } });
  if (!account || account.suspendedAt) return false;
  // Sign-ins from before this check carry no mark; they run out within 7 days.
  return token.pw === undefined || token.pw === passwordMark(account.passwordHash);
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ message: 'No token' });
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  let payload: TokenPayload;
  try {
    payload = verifyToken(token);
  } catch {
    return res.status(401).json({ message: 'Invalid token' });
  }
  // A token outlives the account by up to 7 days, so deleted and suspended members are checked here.
  if (!(await isActiveAccount(payload))) return res.status(401).json({ message: 'Session ended' });
  req.user = { userId: payload.userId, email: payload.email };
  next();
}

export function verifyToken(token: unknown): TokenPayload {
  if (typeof token !== 'string') throw new Error('Invalid token');
  const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  if (typeof payload === 'string' || !Number.isSafeInteger(payload.userId) || payload.userId <= 0 ||
      typeof payload.email !== 'string' || typeof payload.exp !== 'number') throw new Error('Invalid token');
  return { userId: payload.userId, email: payload.email, exp: payload.exp, ...(typeof payload.pw === 'string' ? { pw: payload.pw } : {}) };
}

export function signToken(user: { id: number; email: string; passwordHash: string }): string {
  return jwt.sign({ userId: user.id, email: user.email, pw: passwordMark(user.passwordHash) }, config.jwtSecret, { expiresIn: '7d' });
}
